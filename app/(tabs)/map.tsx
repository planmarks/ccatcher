// app/(tabs)/map.tsx
// Map screen built on MapLibre + OpenStreetMap (fully open source, no API key,
// no billing account). Requires a development build — it does NOT run in Expo
// Go. Build locally with `npx expo run:android`.
import { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  ScrollView,
  Alert,
  Dimensions,
  PanResponder,
  type NativeSyntheticEvent,
} from 'react-native';
import {
  Map,
  Camera,
  GeoJSONSource,
  Layer,
  Marker,
  UserLocation,
  type MapRef,
  type CameraRef,
  type PressEvent,
} from '@maplibre/maplibre-react-native';
import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import * as Location from 'expo-location';
import { useAuth } from '../../src/AuthContext';
import {
  addCamera,
  updateCamera,
  deleteCamera,
  watchVisibleCameras,
  voteCamera,
  getCameraVote,
  CAMERA_TYPES,
  MOUNT_TYPES,
  Camera as CameraDoc,
  CameraAngle,
  CameraType,
  MountType,
  Visibility,
} from '../../src/firestore';
import { fovGeoJSON } from '../../src/geo';
import { colors } from '../../src/theme';

const TYPE_COLOR: Record<CameraType, string> = {
  Genetec: '#2563eb',
  'Motorola/Vigilant': '#16a34a',
  'Leonardo/ELSAG': '#f97316',
  Neology: '#a855f7',
  Rekor: '#ec4899',
  'Axis Communications': '#06b6d4',
  ShotSpotter: '#ef4444',
  'Flock Raven': '#facc15',
};

const INFO_TAGS = ['government', 'private', 'ir', 'trail'] as const;
const TAG_LABEL: Record<(typeof INFO_TAGS)[number], string> = {
  government: 'Govt.',
  private: 'Private',
  ir: 'IR',
  trail: 'Trail',
};

const DEFAULT_ANGLE: CameraAngle = { bearing: 0, width: 45, length: 60 };
const MAX_ANGLES = 6;

// Free OpenStreetMap raster tiles. Fine for a proof of concept; if usage grows,
// switch `tiles` to a self-hosted server or a free-tier key provider.
const OSM_STYLE = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
};

const START: [number, number] = [24.7536, 59.437]; // [lng, lat] — Tallinn

type LatLng = { latitude: number; longitude: number };

const emptyTags = { government: false, private: false, ir: false, trail: false };

export default function MapScreen() {
  const { user, profile } = useAuth();
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const [cameras, setCameras] = useState<CameraDoc[]>([]);

  const lastLoc = useRef<[number, number] | null>(null);
  const zoomRef = useRef(12); // current map zoom, for pin-drag math

  // Tag/Edit form state. `editingId` is null for a brand-new entry.
  const [pin, setPin] = useState<LatLng | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [type, setType] = useState<CameraType>('Genetec');
  const [mountType, setMountType] = useState<MountType>('Post');
  const [angles, setAngles] = useState<CameraAngle[]>([DEFAULT_ANGLE]);
  const [comment, setComment] = useState('');
  const [tags, setTags] = useState(emptyTags);
  const [vis, setVis] = useState<Visibility>('public');
  const [saving, setSaving] = useState(false);

  // Detail/vote sheet state (tapping an existing entry).
  const [detail, setDetail] = useState<CameraDoc | null>(null);
  const [myVote, setMyVote] = useState<1 | -1 | 0>(0);

  useEffect(() => {
    if (!user) return;
    return watchVisibleCameras(user.uid, setCameras);
  }, [user]);

  // Keep the open detail sheet in sync with live data; close it if the entry
  // was removed (e.g. it hit the dislike threshold).
  useEffect(() => {
    setDetail((d) => (d ? cameras.find((c) => c.id === d.id) ?? null : d));
  }, [cameras]);

  // Keep a live location fix so the recentre button is instant.
  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    (async () => {
      const { status } = await Location.getForegroundPermissionsAsync();
      if (status !== 'granted') return;
      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, distanceInterval: 10 },
        (loc) => {
          lastLoc.current = [loc.coords.longitude, loc.coords.latitude];
        }
      );
    })();
    return () => sub?.remove();
  }, []);

  // ---- Pin dragging: long-touch the pin and drag to reposition --------------
  const pinRef = useRef<LatLng | null>(null);
  useEffect(() => {
    pinRef.current = pin;
  }, [pin]);
  const dragStart = useRef<{ lat: number; lng: number } | null>(null);
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        const p = pinRef.current;
        dragStart.current = p ? { lat: p.latitude, lng: p.longitude } : null;
      },
      onPanResponderMove: (_evt, g) => {
        const s = dragStart.current;
        if (!s) return;
        const latRad = (s.lat * Math.PI) / 180;
        // Web-mercator metres-per-pixel at the current zoom (256px tiles).
        const mpp =
          (156543.03392804097 * Math.cos(latRad)) / Math.pow(2, zoomRef.current);
        const dLng = (g.dx * mpp) / (111320 * Math.cos(latRad));
        const dLat = (-g.dy * mpp) / 110540;
        setPin({ latitude: s.lat + dLat, longitude: s.lng + dLng });
      },
      onPanResponderRelease: () => {
        dragStart.current = null;
      },
      onPanResponderTerminate: () => {
        dragStart.current = null;
      },
    })
  ).current;

  const recentre = (center: [number, number], zoom?: number) =>
    cameraRef.current?.flyTo({ center, ...(zoom ? { zoom } : {}), duration: 500 });

  const goToMyLocation = async () => {
    if (lastLoc.current) return recentre(lastLoc.current, 15);
    let { status } = await Location.getForegroundPermissionsAsync();
    if (status !== 'granted')
      ({ status } = await Location.requestForegroundPermissionsAsync());
    if (status !== 'granted')
      return Alert.alert('Location off', 'Allow location to centre the map.');
    const known = await Location.getLastKnownPositionAsync();
    const loc = known ?? (await Location.getCurrentPositionAsync({}));
    const coord: [number, number] = [loc.coords.longitude, loc.coords.latitude];
    lastLoc.current = coord;
    recentre(coord, 15);
  };

  const openNew = (coord: LatLng) => {
    setDetail(null);
    setEditingId(null);
    setPin(coord);
    setType('Genetec');
    setMountType('Post');
    setAngles([{ ...DEFAULT_ANGLE }]);
    setComment('');
    setTags(emptyTags);
    setVis(profile?.visibility ?? 'public');
    recentre([coord.longitude, coord.latitude]);
  };

  const openEdit = (c: CameraDoc) => {
    setDetail(null);
    setEditingId(c.id!);
    setPin({ latitude: c.latitude, longitude: c.longitude });
    setType(c.type);
    setMountType(c.mountType);
    setAngles(c.angles.length ? c.angles.map((a) => ({ ...a })) : [{ ...DEFAULT_ANGLE }]);
    setComment(c.comment ?? '');
    setTags({ ...emptyTags, ...c.tags });
    setVis(c.visibility);
    recentre([c.longitude, c.latitude]);
  };

  const openDetail = async (c: CameraDoc) => {
    setPin(null);
    setEditingId(null);
    setDetail(c);
    setMyVote(0);
    recentre([c.longitude, c.latitude]);
    if (user) setMyVote(await getCameraVote(c.id!, user.uid).catch(() => 0 as const));
  };

  const closeForm = () => {
    setPin(null);
    setEditingId(null);
  };

  const updateAngle = (i: number, patch: Partial<CameraAngle>) =>
    setAngles((prev) => prev.map((a, idx) => (idx === i ? { ...a, ...patch } : a)));
  const addAngle = () =>
    setAngles((prev) => (prev.length >= MAX_ANGLES ? prev : [...prev, { ...DEFAULT_ANGLE }]));
  const removeAngle = (i: number) =>
    setAngles((prev) => (prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== i)));

  const confirm = async () => {
    if (!pin || !user || !profile || saving) return;
    setSaving(true);
    try {
      const common = {
        type,
        mountType,
        angles,
        tags,
        comment: comment.slice(0, 240),
        visibility: vis,
        latitude: pin.latitude,
        longitude: pin.longitude,
      };
      if (editingId) await updateCamera(editingId, common);
      else await addCamera({ ownerId: user.uid, ...common });
      closeForm();
    } catch (e: any) {
      Alert.alert('Could not save', e.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = (id: string) => {
    if (!user || !profile) return;
    Alert.alert('Delete entry?', 'This removes the camera and its 10 XP.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          deleteCamera(id, user.uid, profile.teamId)
            .then(() => {
              closeForm();
              setDetail(null);
            })
            .catch((e) => Alert.alert('Could not delete', e.message)),
      },
    ]);
  };

  const castVote = async (v: 1 | -1) => {
    if (!detail || !user) return;
    const prev = myVote;
    const next = myVote === v ? 0 : v; // tapping your current vote clears it
    setMyVote(next);
    try {
      await voteCamera(detail, user.uid, next);
    } catch (e: any) {
      setMyVote(prev);
      Alert.alert('Could not vote', e.message);
    }
  };

  // Every angle of every visible camera as one FeatureCollection.
  const cameraFeatures = {
    type: 'FeatureCollection' as const,
    features: cameras.flatMap((c) =>
      c.angles.map((a) => {
        const f = fovGeoJSON(
          { latitude: c.latitude, longitude: c.longitude },
          a.bearing,
          TYPE_COLOR[c.type] ?? '#2563eb',
          a.width,
          a.length
        );
        return { ...f, properties: { ...f.properties, id: c.id, ownerId: c.ownerId } };
      })
    ),
  };

  const previewFeatures = pin
    ? {
        type: 'FeatureCollection' as const,
        features: angles.map((a) =>
          fovGeoJSON(pin, a.bearing, TYPE_COLOR[type], a.width, a.length)
        ),
      }
    : null;

  const isMine = (c: CameraDoc) => c.ownerId === user?.uid;

  return (
    <View style={styles.container}>
      <Map
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        androidView="texture"
        mapStyle={JSON.stringify(OSM_STYLE)}
        onRegionDidChange={(e: NativeSyntheticEvent<any>) => {
          const z = e?.nativeEvent?.zoom;
          if (typeof z === 'number') zoomRef.current = z;
        }}
        onPress={async (e: NativeSyntheticEvent<PressEvent>) => {
          if (pin || detail) return; // a sheet is open
          const [x, y] = e.nativeEvent.point;
          const [lng, lat] = e.nativeEvent.lngLat;
          const r = 16;
          try {
            const fc = await mapRef.current?.queryRenderedFeatures(
              [
                [x - r, y - r],
                [x + r, y + r],
              ],
              { layers: ['cameras-fill'] }
            );
            const id = fc?.[0]?.properties?.id as string | undefined;
            const cam = id ? cameras.find((c) => c.id === id) : undefined;
            if (cam) return openDetail(cam);
          } catch {
            // fall through to creating a new entry
          }
          openNew({ latitude: lat, longitude: lng });
        }}
        onLongPress={async (e: NativeSyntheticEvent<PressEvent>) => {
          if (pin || detail) return;
          const [x, y] = e.nativeEvent.point;
          const r = 18;
          try {
            const fc = await mapRef.current?.queryRenderedFeatures(
              [
                [x - r, y - r],
                [x + r, y + r],
              ],
              { layers: ['cameras-fill'] }
            );
            const id = fc?.[0]?.properties?.id as string | undefined;
            const cam = id ? cameras.find((c) => c.id === id) : undefined;
            if (cam && isMine(cam)) openEdit(cam);
          } catch {
            // ignore
          }
        }}
      >
        <Camera ref={cameraRef} initialViewState={{ center: START, zoom: 12 }} />
        <UserLocation />

        {/* Saved camera wedges */}
        <GeoJSONSource id="cameras" data={cameraFeatures}>
          <Layer id="cameras-fill" type="fill" paint={{ 'fill-color': ['get', 'color'], 'fill-opacity': 0.25 }} />
          <Layer id="cameras-line" type="line" paint={{ 'line-color': ['get', 'color'], 'line-width': 1 }} />
        </GeoJSONSource>

        {/* Saved camera dots */}
        {cameras.map((c) => (
          <Marker key={c.id} lngLat={[c.longitude, c.latitude]}>
            <View style={[styles.dot, { backgroundColor: TYPE_COLOR[c.type] ?? '#2563eb' }]} />
          </Marker>
        ))}

        {/* Live preview of the pin being placed/edited (one wedge per angle) */}
        {previewFeatures && pin && (
          <>
            <GeoJSONSource id="preview" data={previewFeatures}>
              <Layer id="preview-fill" type="fill" paint={{ 'fill-color': ['get', 'color'], 'fill-opacity': 0.4 }} />
              <Layer id="preview-line" type="line" paint={{ 'line-color': ['get', 'color'], 'line-width': 2 }} />
            </GeoJSONSource>
            <Marker lngLat={[pin.longitude, pin.latitude]}>
              <View style={styles.pinHit} {...pan.panHandlers}>
                <View style={[styles.dot, styles.dotBig, { backgroundColor: TYPE_COLOR[type] }]} />
              </View>
            </Marker>
          </>
        )}
      </Map>

      {!pin && !detail && (
        <Pressable style={styles.myLocation} onPress={goToMyLocation}>
          <Ionicons name="locate" size={24} color={colors.accent} />
        </Pressable>
      )}

      {/* ---- Detail / vote sheet ---- */}
      {detail && (
        <View style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <View style={styles.detailTitleRow}>
              <View style={[styles.typeDot, { backgroundColor: TYPE_COLOR[detail.type] ?? '#2563eb' }]} />
              <Text style={styles.sheetTitle}>{detail.type}</Text>
            </View>
            <Text style={styles.coords}>
              {detail.latitude.toFixed(5)}, {detail.longitude.toFixed(5)}
            </Text>

            <DetailRow label="Mount" value={detail.mountType} />
            <DetailRow
              label="Angles"
              value={`${detail.angles.length} angle${detail.angles.length > 1 ? 's' : ''}`}
            />
            {!!detail.comment && <DetailRow label="Notes" value={detail.comment} />}
            <DetailRow label="Likes" value={`👍 ${detail.likes}   👎 ${detail.dislikes}`} />

            {isMine(detail) ? (
              <View style={[styles.row, { marginTop: 16 }]}>
                <Pressable style={[styles.btn, styles.btnGhost]} onPress={() => openEdit(detail)}>
                  <Text style={styles.btnGhostText}>Edit</Text>
                </Pressable>
                <Pressable style={[styles.btn, styles.btnDanger]} onPress={() => remove(detail.id!)}>
                  <Text style={styles.btnDangerText}>Delete</Text>
                </Pressable>
              </View>
            ) : (
              <View style={[styles.row, { marginTop: 16 }]}>
                <Pressable
                  style={[styles.btn, styles.voteBtn, myVote === 1 && styles.voteUpOn]}
                  onPress={() => castVote(1)}
                >
                  <Text style={[styles.voteText, myVote === 1 && styles.voteTextOn]}>
                    👍 Like
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.btn, styles.voteBtn, myVote === -1 && styles.voteDownOn]}
                  onPress={() => castVote(-1)}
                >
                  <Text style={[styles.voteText, myVote === -1 && styles.voteTextOn]}>
                    👎 Dislike
                  </Text>
                </Pressable>
              </View>
            )}

            <Pressable style={styles.closeBtn} onPress={() => setDetail(null)}>
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </ScrollView>
        </View>
      )}

      {/* ---- Tag / Edit form ---- */}
      {pin && (
        <View style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.sheetTitle}>
              {editingId ? 'Edit Camera' : 'Tag a New Camera'}
            </Text>
            <Text style={styles.coords}>
              {pin.latitude.toFixed(5)}, {pin.longitude.toFixed(5)} · drag the pin to adjust
            </Text>

            <Text style={styles.label}>Camera type</Text>
            <View style={styles.wrap}>
              {CAMERA_TYPES.map((t) => (
                <Pressable
                  key={t}
                  onPress={() => setType(t)}
                  style={[styles.chip, type === t && styles.chipOn]}
                >
                  <Text style={[styles.chipText, type === t && styles.chipTextOn]}>{t}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Mount type</Text>
            <View style={styles.wrap}>
              {MOUNT_TYPES.map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setMountType(m)}
                  style={[styles.chip, mountType === m && styles.chipOn]}
                >
                  <Text style={[styles.chipText, mountType === m && styles.chipTextOn]}>{m}</Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.anglesHeader}>
              <Text style={styles.label}>View angles</Text>
              {angles.length < MAX_ANGLES && (
                <Pressable onPress={addAngle}>
                  <Text style={styles.addAngle}>+ Add angle</Text>
                </Pressable>
              )}
            </View>
            {angles.map((a, i) => (
              <View key={i} style={styles.angleCard}>
                <View style={styles.angleHeader}>
                  <Text style={styles.angleTitle}>Angle {i + 1}</Text>
                  {angles.length > 1 && (
                    <Pressable onPress={() => removeAngle(i)} hitSlop={8}>
                      <Text style={styles.removeX}>✕</Text>
                    </Pressable>
                  )}
                </View>
                <Text style={styles.subLabel}>Direction: {Math.round(a.bearing)}°</Text>
                <Slider
                  minimumValue={0}
                  maximumValue={360}
                  value={a.bearing}
                  onValueChange={(v) => updateAngle(i, { bearing: v })}
                  minimumTrackTintColor={colors.accent}
                  maximumTrackTintColor="#3a3d52"
                  thumbTintColor={colors.accent}
                />
                <Text style={styles.subLabel}>Width: {Math.round(a.width)}°</Text>
                <Slider
                  minimumValue={10}
                  maximumValue={170}
                  value={a.width}
                  onValueChange={(v) => updateAngle(i, { width: v })}
                  minimumTrackTintColor={colors.accent}
                  maximumTrackTintColor="#3a3d52"
                  thumbTintColor={colors.accent}
                />
                <Text style={styles.subLabel}>Length: {Math.round(a.length)} m</Text>
                <Slider
                  minimumValue={20}
                  maximumValue={250}
                  value={a.length}
                  onValueChange={(v) => updateAngle(i, { length: v })}
                  minimumTrackTintColor={colors.accent}
                  maximumTrackTintColor="#3a3d52"
                  thumbTintColor={colors.accent}
                />
              </View>
            ))}

            <Text style={styles.label}>Additional info</Text>
            <View style={styles.wrap}>
              {INFO_TAGS.map((tag) => (
                <Pressable
                  key={tag}
                  onPress={() => setTags((p) => ({ ...p, [tag]: !p[tag] }))}
                  style={[styles.chip, tags[tag] && styles.chipOn]}
                >
                  <Text style={[styles.chipText, tags[tag] && styles.chipTextOn]}>
                    {TAG_LABEL[tag]}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Comments ({comment.length}/240)</Text>
            <TextInput
              style={styles.comment}
              placeholder="Optional notes…"
              placeholderTextColor={colors.placeholder}
              value={comment}
              onChangeText={(t) => setComment(t.slice(0, 240))}
              multiline
              maxLength={240}
            />

            {editingId && (
              <Pressable style={styles.deleteBtn} onPress={() => remove(editingId)}>
                <Text style={styles.deleteText}>Delete</Text>
              </Pressable>
            )}

            <View style={[styles.row, { marginTop: 14 }]}>
              <Pressable style={[styles.btn, styles.btnGhost]} onPress={closeForm}>
                <Text style={styles.btnGhostText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.btn, styles.btnPrimary, saving && { opacity: 0.6 }]}
                onPress={confirm}
                disabled={saving}
              >
                <Text style={styles.btnPrimaryText}>Confirm</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      )}
    </View>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: '#fff' },
  dotBig: { width: 22, height: 22, borderRadius: 11 },
  pinHit: { padding: 16, alignItems: 'center', justifyContent: 'center' },
  myLocation: {
    position: 'absolute', right: 16, bottom: 32, width: 52, height: 52,
    borderRadius: 26, backgroundColor: colors.card, alignItems: 'center',
    justifyContent: 'center', elevation: 4, shadowOpacity: 0.3, shadowRadius: 4,
    borderWidth: 1, borderColor: colors.accent,
  },
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    backgroundColor: colors.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 20, maxHeight: '78%', borderTopWidth: 1, borderColor: '#23263a',
  },
  sheetTitle: { fontSize: 22, fontWeight: '800', color: colors.text },
  coords: { color: colors.placeholder, marginTop: 2, marginBottom: 6, fontSize: 12 },
  label: { fontWeight: '600', marginTop: 14, marginBottom: 6, color: colors.text },
  subLabel: { color: colors.text, opacity: 0.85, marginTop: 6, fontSize: 13 },
  row: { flexDirection: 'row', gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20,
    borderWidth: 1.5, borderColor: colors.accent, backgroundColor: 'transparent',
  },
  chipOn: { backgroundColor: colors.accent },
  chipText: { fontWeight: '700', color: colors.accent, fontSize: 13 },
  chipTextOn: { color: colors.onAccent },
  anglesHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  addAngle: { color: colors.accent, fontWeight: '800', marginTop: 14 },
  angleCard: {
    backgroundColor: colors.card, borderRadius: 12, padding: 12, marginTop: 10,
  },
  angleHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  angleTitle: { color: colors.text, fontWeight: '700' },
  removeX: { color: colors.danger, fontWeight: '900', fontSize: 16, paddingHorizontal: 6 },
  comment: {
    borderWidth: 1.5, borderColor: colors.accent, borderRadius: 10, padding: 12,
    minHeight: 64, textAlignVertical: 'top', color: colors.text,
  },
  deleteBtn: {
    marginTop: 16, paddingVertical: 14, borderRadius: 10, alignItems: 'center',
    borderWidth: 1.5, borderColor: colors.danger,
  },
  deleteText: { color: colors.danger, fontWeight: '800' },
  btn: { flex: 1, paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  btnGhost: { borderWidth: 1.5, borderColor: colors.accent },
  btnGhostText: { color: colors.accent, fontWeight: '800' },
  btnPrimary: { backgroundColor: colors.accent },
  btnPrimaryText: { color: colors.onAccent, fontWeight: '800' },
  btnDanger: { borderWidth: 1.5, borderColor: colors.danger },
  btnDangerText: { color: colors.danger, fontWeight: '800' },
  // Detail sheet
  detailTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  typeDot: { width: 16, height: 16, borderRadius: 8 },
  detailRow: { flexDirection: 'row', marginTop: 8 },
  detailLabel: { width: 80, color: colors.placeholder },
  detailValue: { flex: 1, color: colors.text, fontWeight: '600' },
  voteBtn: { borderWidth: 1.5, borderColor: '#3a3d52' },
  voteUpOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  voteDownOn: { backgroundColor: colors.danger, borderColor: colors.danger },
  voteText: { color: colors.text, fontWeight: '800' },
  voteTextOn: { color: '#fff' },
  closeBtn: { marginTop: 14, alignItems: 'center', paddingVertical: 10 },
  closeText: { color: colors.linkMuted, fontWeight: '700' },
});
