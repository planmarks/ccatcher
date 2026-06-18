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
  Switch,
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
import AsyncStorage from '@react-native-async-storage/async-storage';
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
const colorForType = (t: string) => TYPE_COLOR[t as CameraType] ?? '#22c55e';
const isKnownType = (t: string) => (CAMERA_TYPES as string[]).includes(t);
const isKnownMount = (m: string) => (MOUNT_TYPES as string[]).includes(m);

const DEFAULT_ANGLE: CameraAngle = { bearing: 0, width: 45, length: 60 };
const MAX_ANGLES = 6;
const TIPS_KEY = 'ccatcher.mapTipsSeen';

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
  const zoomRef = useRef(12);

  // Form (create/edit) state
  const [pin, setPin] = useState<LatLng | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [type, setType] = useState('');
  const [mountType, setMountType] = useState('');
  const [angles, setAngles] = useState<CameraAngle[]>([{ ...DEFAULT_ANGLE }]);
  const [comment, setComment] = useState('');
  const [tags, setTags] = useState(emptyTags);
  const [vis, setVis] = useState<'public' | 'private'>('public');
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  // Accordion + custom-entry state
  const [typeOpen, setTypeOpen] = useState(false);
  const [mountOpen, setMountOpen] = useState(false);
  const [angleOpen, setAngleOpen] = useState(false);
  const [typeOther, setTypeOther] = useState(false);
  const [mountOther, setMountOther] = useState(false);

  // Detail/vote sheet
  const [detail, setDetail] = useState<CameraDoc | null>(null);
  const [myVote, setMyVote] = useState<1 | -1 | 0>(0);

  // Filter sheet
  const [filterOpen, setFilterOpen] = useState(false);
  const [showView, setShowView] = useState(true);
  const [typeOn, setTypeOn] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(CAMERA_TYPES.map((t) => [t, true]))
  );
  const [mountOn, setMountOn] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(MOUNT_TYPES.map((m) => [m, true]))
  );
  const [typeFilterOpen, setTypeFilterOpen] = useState(false);
  const [mountFilterOpen, setMountFilterOpen] = useState(false);

  // First-run tooltips
  const [tipsVisible, setTipsVisible] = useState(false);

  // "Placing" mode: after tapping the + button, the next map tap drops a new
  // entry at those coordinates — no hit-testing involved, so it's reliable.
  const [placing, setPlacing] = useState(false);

  useEffect(() => {
    if (!user) return;
    return watchVisibleCameras(user.uid, setCameras);
  }, [user]);

  useEffect(() => {
    setDetail((d) => (d ? cameras.find((c) => c.id === d.id) ?? null : d));
  }, [cameras]);

  useEffect(() => {
    AsyncStorage.getItem(TIPS_KEY).then((v) => {
      if (!v) setTipsVisible(true);
    });
  }, []);

  const dismissTips = () => {
    setTipsVisible(false);
    AsyncStorage.setItem(TIPS_KEY, '1').catch(() => {});
  };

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

  // ---- Pin dragging -------------------------------------------------------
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
        setDragging(true); // 1.2: drop the sheet so the map is easier to navigate
      },
      onPanResponderMove: (_evt, g) => {
        const s = dragStart.current;
        if (!s) return;
        const latRad = (s.lat * Math.PI) / 180;
        const mpp =
          (156543.03392804097 * Math.cos(latRad)) / Math.pow(2, zoomRef.current);
        const dLng = (g.dx * mpp) / (111320 * Math.cos(latRad));
        const dLat = (-g.dy * mpp) / 110540;
        setPin({ latitude: s.lat + dLat, longitude: s.lng + dLng });
      },
      onPanResponderRelease: () => {
        dragStart.current = null;
        setDragging(false);
      },
      onPanResponderTerminate: () => {
        dragStart.current = null;
        setDragging(false);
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

  const resetAccordion = () => {
    setTypeOpen(false);
    setMountOpen(false);
    setAngleOpen(false);
    setTypeOther(false);
    setMountOther(false);
  };

  const openNew = (coord: LatLng) => {
    setDetail(null);
    setFilterOpen(false);
    setEditingId(null);
    setPin(coord);
    setType('');
    setMountType('');
    setAngles([{ ...DEFAULT_ANGLE }]);
    setComment('');
    setTags(emptyTags);
    setVis(profile?.visibility ?? 'public');
    resetAccordion();
    recentre([coord.longitude, coord.latitude]);
  };

  const openEdit = (c: CameraDoc) => {
    setDetail(null);
    setFilterOpen(false);
    setEditingId(c.id!);
    setPin({ latitude: c.latitude, longitude: c.longitude });
    setType(c.type);
    setMountType(c.mountType);
    setAngles(c.angles.length ? c.angles.map((a) => ({ ...a })) : [{ ...DEFAULT_ANGLE }]);
    setComment(c.comment ?? '');
    setTags({ ...emptyTags, ...c.tags });
    setVis(c.visibility);
    resetAccordion();
    setTypeOther(!isKnownType(c.type));
    setMountOther(!isKnownMount(c.mountType));
    recentre([c.longitude, c.latitude]);
  };

  const openDetail = async (c: CameraDoc) => {
    setPin(null);
    setFilterOpen(false);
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
    if (!type.trim()) return Alert.alert('Pick a camera type');
    if (!mountType.trim()) return Alert.alert('Pick a mount type');
    setSaving(true);
    try {
      const common = {
        type: type.trim(),
        mountType: mountType.trim(),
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
    const next = myVote === v ? 0 : v;
    setMyVote(next);
    try {
      await voteCamera(detail, user.uid, next);
    } catch (e: any) {
      setMyVote(prev);
      Alert.alert('Could not vote', e.message);
    }
  };

  // ---- Filtering ----------------------------------------------------------
  const passesFilter = (c: CameraDoc) =>
    (!isKnownType(c.type) || typeOn[c.type]) &&
    (!isKnownMount(c.mountType) || mountOn[c.mountType]);
  const visibleCameras = cameras.filter(passesFilter);

  const cameraFeatures = {
    type: 'FeatureCollection' as const,
    features: showView
      ? visibleCameras.flatMap((c) =>
          c.angles.map((a) => {
            const f = fovGeoJSON(
              { latitude: c.latitude, longitude: c.longitude },
              a.bearing,
              colorForType(c.type),
              a.width,
              a.length
            );
            return { ...f, properties: { ...f.properties, id: c.id } };
          })
        )
      : [],
  };

  // One point per visible camera (the coordinate dot). Always shown; the
  // "Show camera view" toggle only affects the wedges above.
  const dotFeatures = {
    type: 'FeatureCollection' as const,
    features: visibleCameras.map((c) => ({
      type: 'Feature' as const,
      properties: { id: c.id, color: colorForType(c.type) },
      geometry: { type: 'Point' as const, coordinates: [c.longitude, c.latitude] },
    })),
  };

  const previewFeatures = pin
    ? {
        type: 'FeatureCollection' as const,
        features: angles.map((a) =>
          fovGeoJSON(pin, a.bearing, colorForType(type), a.width, a.length)
        ),
      }
    : null;

  const isMine = (c: CameraDoc) => c.ownerId === user?.uid;
  const anySheet = !!pin || !!detail || filterOpen;

  // Reliable hit-test: which camera's coordinate dot (if any) is at a pixel
  // point. Takes the already-captured point so callers never touch a recycled
  // native event after awaiting.
  const entryAt = async (point: [number, number]): Promise<CameraDoc | null> => {
    const [x, y] = point;
    const r = 18; // px tolerance around the dot
    try {
      const query = mapRef.current?.queryRenderedFeatures(
        [
          [x - r, y - r],
          [x + r, y + r],
        ],
        { layers: ['cameras-dots'] }
      );
      // Never let a hung native query block the handler.
      const fc = await Promise.race([
        query,
        new Promise<undefined>((res) => setTimeout(() => res(undefined), 1500)),
      ]);
      const id = (fc as any)?.[0]?.properties?.id as string | undefined;
      return (id && cameras.find((c) => c.id === id)) || null;
    } catch {
      return null;
    }
  };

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
        onPress={(e: NativeSyntheticEvent<PressEvent>) => {
          if (anySheet) return;
          const ne = e.nativeEvent;
          // PLACING mode (after the + button): drop a new entry here. Fully
          // synchronous — no hit-test, no await — so it always works.
          if (placing) {
            const lng = ne.lngLat[0];
            const lat = ne.lngLat[1];
            setPlacing(false);
            openNew({ latitude: lat, longitude: lng });
            return;
          }
          // Otherwise, tapping a coordinate dot opens that entry. Empty taps do
          // nothing (creation goes through the + button).
          const point = ne.point;
          entryAt(point).then((cam) => {
            if (cam) openDetail(cam);
          });
        }}
        onLongPress={(e: NativeSyntheticEvent<PressEvent>) => {
          if (anySheet || placing) return;
          const point = e.nativeEvent.point;
          entryAt(point).then((cam) => {
            if (cam) openDetail(cam);
          });
        }}
      >
        <Camera ref={cameraRef} initialViewState={{ center: START, zoom: 12 }} />
        {/* heading => directional arrow while moving */}
        <UserLocation heading />

        {/* Saved camera wedges (hidden when "Show camera view" is off) */}
        <GeoJSONSource id="cameras" data={cameraFeatures}>
          <Layer id="cameras-fill" type="fill" paint={{ 'fill-color': ['get', 'color'], 'fill-opacity': 0.25 }} />
          <Layer id="cameras-line" type="line" paint={{ 'line-color': ['get', 'color'], 'line-width': 1 }} />
        </GeoJSONSource>

        {/* Coordinate dots as a circle layer. Unlike Marker presses (unreliable
            on Android), a layer is hit-testable via the map's onPress/onLongPress. */}
        <GeoJSONSource id="cameraDots" data={dotFeatures}>
          <Layer
            id="cameras-dots"
            type="circle"
            paint={{
              'circle-radius': 7,
              'circle-color': ['get', 'color'],
              'circle-stroke-width': 2,
              'circle-stroke-color': '#ffffff',
            }}
          />
        </GeoJSONSource>

        {/* Live preview of the pin being placed/edited (always shown — 1.4.4) */}
        {previewFeatures && pin && (
          <>
            <GeoJSONSource id="preview" data={previewFeatures}>
              <Layer id="preview-fill" type="fill" paint={{ 'fill-color': ['get', 'color'], 'fill-opacity': 0.4 }} />
              <Layer id="preview-line" type="line" paint={{ 'line-color': ['get', 'color'], 'line-width': 2 }} />
            </GeoJSONSource>
            <Marker lngLat={[pin.longitude, pin.latitude]}>
              <View style={styles.pinHit} {...pan.panHandlers}>
                <View style={[styles.dot, styles.dotBig, { backgroundColor: colorForType(type) }]} />
              </View>
            </Marker>
          </>
        )}
      </Map>

      {/* Floating buttons */}
      {!anySheet && !placing && (
        <>
          <Pressable style={[styles.fab, styles.fabAdd]} onPress={() => setPlacing(true)}>
            <Ionicons name="add" size={28} color={colors.onAccent} />
          </Pressable>
          <Pressable style={[styles.fab, styles.fabFilter]} onPress={() => setFilterOpen(true)}>
            <Ionicons name="options" size={22} color={colors.accent} />
          </Pressable>
          <Pressable style={[styles.fab, styles.fabLoc]} onPress={goToMyLocation}>
            <Ionicons name="locate" size={24} color={colors.accent} />
          </Pressable>
        </>
      )}

      {/* "Tap to place" banner shown while in placing mode */}
      {placing && !anySheet && (
        <View style={styles.placeBanner}>
          <Text style={styles.placeText}>Tap anywhere on the map to place the camera</Text>
          <Pressable onPress={() => setPlacing(false)} hitSlop={8}>
            <Text style={styles.placeCancel}>Cancel</Text>
          </Pressable>
        </View>
      )}

      {/* First-run tooltips */}
      {tipsVisible && !anySheet && (
        <View style={styles.tipsOverlay}>
          <View style={styles.tipsCard}>
            <Text style={styles.tipsTitle}>Welcome to the map</Text>
            <Text style={styles.tip}>• Tap the + button, then tap the map to add a camera entry.</Text>
            <Text style={styles.tip}>• While adding, press &amp; drag the dot to fine-tune its position.</Text>
            <Text style={styles.tip}>• Tap an entry’s dot to open it (and edit your own).</Text>
            <Pressable style={styles.tipsBtn} onPress={dismissTips}>
              <Text style={styles.tipsBtnText}>Got it</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* ---- Detail / vote sheet ---- */}
      {detail && (
        <View style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <View style={styles.detailTitleRow}>
              <View style={[styles.typeDot, { backgroundColor: colorForType(detail.type) }]} />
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
            <DetailRow label="Votes" value={`👍 ${detail.likes}   👎 ${detail.dislikes}`} />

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
                  <Text style={[styles.voteText, myVote === 1 && styles.voteTextOn]}>👍 Like</Text>
                </Pressable>
                <Pressable
                  style={[styles.btn, styles.voteBtn, myVote === -1 && styles.voteDownOn]}
                  onPress={() => castVote(-1)}
                >
                  <Text style={[styles.voteText, myVote === -1 && styles.voteTextOn]}>👎 Dislike</Text>
                </Pressable>
              </View>
            )}
            <Pressable style={styles.closeBtn} onPress={() => setDetail(null)}>
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </ScrollView>
        </View>
      )}

      {/* ---- Filter sheet ---- */}
      {filterOpen && (
        <View style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.sheetTitle}>Filters</Text>

            <View style={[styles.toggleRow, { marginTop: 16 }]}>
              <Text style={styles.toggleLabel}>Show camera view</Text>
              <Switch
                value={showView}
                onValueChange={setShowView}
                trackColor={{ true: colors.accent, false: '#3a3d52' }}
                thumbColor="#ffffff"
              />
            </View>

            <DropHeader
              label="Camera type"
              open={typeFilterOpen}
              onToggle={() => setTypeFilterOpen((v) => !v)}
            />
            {typeFilterOpen &&
              CAMERA_TYPES.map((t) => (
                <View key={t} style={styles.filterRow}>
                  <Text style={styles.filterLabel}>{t}</Text>
                  <Switch
                    value={typeOn[t]}
                    onValueChange={(v) => setTypeOn((p) => ({ ...p, [t]: v }))}
                    trackColor={{ true: colors.accent, false: '#3a3d52' }}
                    thumbColor="#ffffff"
                  />
                </View>
              ))}

            <DropHeader
              label="Mount type"
              open={mountFilterOpen}
              onToggle={() => setMountFilterOpen((v) => !v)}
            />
            {mountFilterOpen &&
              MOUNT_TYPES.map((m) => (
                <View key={m} style={styles.filterRow}>
                  <Text style={styles.filterLabel}>{m}</Text>
                  <Switch
                    value={mountOn[m]}
                    onValueChange={(v) => setMountOn((p) => ({ ...p, [m]: v }))}
                    trackColor={{ true: colors.accent, false: '#3a3d52' }}
                    thumbColor="#ffffff"
                  />
                </View>
              ))}

            <Pressable style={styles.closeBtn} onPress={() => setFilterOpen(false)}>
              <Text style={styles.closeText}>Done</Text>
            </Pressable>
          </ScrollView>
        </View>
      )}

      {/* ---- Tag / Edit form ---- */}
      {pin && (
        <View style={[styles.sheet, dragging && styles.sheetDragging]}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.sheetTitle}>{editingId ? 'Edit Camera' : 'Tag a New Camera'}</Text>
            <Text style={styles.coords}>
              {pin.latitude.toFixed(5)}, {pin.longitude.toFixed(5)} · drag the pin to adjust
            </Text>

            {/* Camera type dropdown */}
            <DropHeader
              label="Camera type"
              value={type || 'Select'}
              placeholder={!type}
              open={typeOpen}
              onToggle={() => setTypeOpen((v) => !v)}
            />
            {typeOpen && (
              <View style={styles.dropBody}>
                {CAMERA_TYPES.map((t) => (
                  <Pressable
                    key={t}
                    onPress={() => {
                      setType(t);
                      setTypeOther(false);
                      setTypeOpen(false);
                    }}
                  >
                    <Text style={[styles.optText, type === t && styles.optTextOn]}>{t}</Text>
                  </Pressable>
                ))}
                <Pressable onPress={() => { setTypeOther(true); setType(''); }}>
                  <Text style={[styles.optText, typeOther && styles.optTextOn]}>[ Other ]</Text>
                </Pressable>
                {typeOther && (
                  <TextInput
                    style={styles.otherInput}
                    placeholder="Type the camera make/model"
                    placeholderTextColor={colors.placeholder}
                    value={type}
                    onChangeText={setType}
                    autoFocus
                  />
                )}
              </View>
            )}

            {/* Mount type dropdown */}
            <DropHeader
              label="Mount type"
              value={mountType || 'Select'}
              placeholder={!mountType}
              open={mountOpen}
              onToggle={() => setMountOpen((v) => !v)}
            />
            {mountOpen && (
              <View style={styles.dropBody}>
                {MOUNT_TYPES.map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => {
                      setMountType(m);
                      setMountOther(false);
                      setMountOpen(false);
                    }}
                  >
                    <Text style={[styles.optText, mountType === m && styles.optTextOn]}>{m}</Text>
                  </Pressable>
                ))}
                <Pressable onPress={() => { setMountOther(true); setMountType(''); }}>
                  <Text style={[styles.optText, mountOther && styles.optTextOn]}>[ Other ]</Text>
                </Pressable>
                {mountOther && (
                  <TextInput
                    style={styles.otherInput}
                    placeholder="Type the mount"
                    placeholderTextColor={colors.placeholder}
                    value={mountType}
                    onChangeText={setMountType}
                    autoFocus
                  />
                )}
              </View>
            )}

            {/* View angle dropdown */}
            <DropHeader
              label="View angle:"
              value="Adjust"
              placeholder
              open={angleOpen}
              onToggle={() => setAngleOpen((v) => !v)}
            />
            {angleOpen && (
              <View style={styles.dropBody}>
                <View style={styles.anglesHeader}>
                  <Text style={styles.optText}>{angles.length} angle{angles.length > 1 ? 's' : ''}</Text>
                  {angles.length < MAX_ANGLES && (
                    <Pressable onPress={addAngle}>
                      <Text style={styles.addAngle}>+ Add Angle</Text>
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
                    <Slider minimumValue={0} maximumValue={360} value={a.bearing}
                      onValueChange={(v) => updateAngle(i, { bearing: v })}
                      minimumTrackTintColor={colors.accent} maximumTrackTintColor="#3a3d52" thumbTintColor={colors.accent} />
                    <Text style={styles.subLabel}>Width: {Math.round(a.width)}°</Text>
                    <Slider minimumValue={10} maximumValue={170} value={a.width}
                      onValueChange={(v) => updateAngle(i, { width: v })}
                      minimumTrackTintColor={colors.accent} maximumTrackTintColor="#3a3d52" thumbTintColor={colors.accent} />
                    <Text style={styles.subLabel}>Length: {Math.round(a.length)} m</Text>
                    <Slider minimumValue={20} maximumValue={250} value={a.length}
                      onValueChange={(v) => updateAngle(i, { length: v })}
                      minimumTrackTintColor={colors.accent} maximumTrackTintColor="#3a3d52" thumbTintColor={colors.accent} />
                  </View>
                ))}
              </View>
            )}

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

function DropHeader({
  label,
  value,
  placeholder,
  open,
  onToggle,
}: {
  label: string;
  value?: string;
  placeholder?: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <Pressable style={styles.dropHeader} onPress={onToggle}>
      <Text style={styles.dropLabel}>{label}</Text>
      <Ionicons
        name={open ? 'chevron-up-circle-outline' : 'chevron-down-circle-outline'}
        size={22}
        color={colors.accent}
      />
      {value !== undefined && (
        <Text style={[styles.dropValue, placeholder && styles.dropPlaceholder]}>{value}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: '#fff' },
  dotBig: { width: 22, height: 22, borderRadius: 11 },
  dotHit: { padding: 8 },
  pinHit: { padding: 16, alignItems: 'center', justifyContent: 'center' },
  fab: {
    position: 'absolute', right: 16, width: 52, height: 52, borderRadius: 26,
    backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center',
    elevation: 4, shadowOpacity: 0.3, shadowRadius: 4, borderWidth: 1, borderColor: colors.accent,
  },
  fabLoc: { bottom: 32 },
  fabFilter: { bottom: 96 },
  fabAdd: { bottom: 160, backgroundColor: colors.accent, borderColor: colors.accent },
  placeBanner: {
    position: 'absolute', top: 56, left: 16, right: 16,
    backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.accent,
    borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 12, elevation: 6,
  },
  placeText: { color: colors.text, flex: 1, fontWeight: '600' },
  placeCancel: { color: colors.danger, fontWeight: '800' },
  // Tooltips
  tipsOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 28,
  },
  tipsCard: { alignSelf: 'stretch', backgroundColor: colors.bg, borderRadius: 16, borderWidth: 1.5, borderColor: colors.accent, padding: 22 },
  tipsTitle: { color: colors.text, fontWeight: '800', fontSize: 18, marginBottom: 14 },
  tip: { color: colors.text, fontSize: 14, marginBottom: 10, lineHeight: 20 },
  tipsBtn: { marginTop: 8, backgroundColor: colors.accent, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  tipsBtnText: { color: colors.onAccent, fontWeight: '800', fontSize: 16 },
  // Sheets
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    backgroundColor: colors.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 20, maxHeight: '78%', borderTopWidth: 1, borderColor: '#23263a',
  },
  sheetDragging: { transform: [{ translateY: 320 }] },
  sheetTitle: { fontSize: 22, fontWeight: '800', color: colors.text },
  coords: { color: colors.placeholder, marginTop: 2, marginBottom: 6, fontSize: 12 },
  label: { fontWeight: '600', marginTop: 18, marginBottom: 6, color: colors.text },
  subLabel: { color: colors.text, opacity: 0.85, marginTop: 6, fontSize: 13 },
  row: { flexDirection: 'row', gap: 10 },
  // Dropdown accordion
  dropHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 20 },
  dropLabel: { color: colors.text, fontSize: 16 },
  dropValue: { color: colors.accent, fontSize: 16, fontWeight: '600' },
  dropPlaceholder: { color: colors.placeholder, fontStyle: 'italic', fontWeight: '400' },
  dropBody: { marginTop: 8, paddingLeft: 8 },
  optText: { color: colors.accent, fontSize: 15, paddingVertical: 7 },
  optTextOn: { fontWeight: '800', textDecorationLine: 'underline' },
  otherInput: {
    borderWidth: 1.5, borderColor: colors.accent, borderRadius: 10, padding: 10,
    color: colors.text, marginTop: 6,
  },
  anglesHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  addAngle: { color: colors.accent, fontWeight: '800' },
  angleCard: { backgroundColor: colors.card, borderRadius: 12, padding: 12, marginTop: 10 },
  angleHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  angleTitle: { color: colors.text, fontWeight: '700' },
  removeX: { color: colors.danger, fontWeight: '900', fontSize: 16, paddingHorizontal: 6 },
  comment: {
    borderWidth: 1.5, borderColor: colors.accent, borderRadius: 10, padding: 12,
    minHeight: 64, textAlignVertical: 'top', color: colors.text,
  },
  deleteBtn: { marginTop: 16, paddingVertical: 14, borderRadius: 10, alignItems: 'center', borderWidth: 1.5, borderColor: colors.danger },
  deleteText: { color: colors.danger, fontWeight: '800' },
  btn: { flex: 1, paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  btnGhost: { borderWidth: 1.5, borderColor: colors.accent },
  btnGhostText: { color: colors.accent, fontWeight: '800' },
  btnPrimary: { backgroundColor: colors.accent },
  btnPrimaryText: { color: colors.onAccent, fontWeight: '800' },
  btnDanger: { borderWidth: 1.5, borderColor: colors.danger },
  btnDangerText: { color: colors.danger, fontWeight: '800' },
  // Detail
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
  // Filter
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toggleLabel: { color: colors.text, fontSize: 16, fontWeight: '700' },
  filterRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 6, paddingLeft: 8,
  },
  filterLabel: { color: colors.text, fontSize: 15 },
});
