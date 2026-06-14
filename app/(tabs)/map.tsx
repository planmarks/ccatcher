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
  Camera as CameraDoc,
  CameraType,
  Visibility,
} from '../../src/firestore';
import { fovGeoJSON } from '../../src/geo';
import { colors } from '../../src/theme';

const CAMERA_TYPES: CameraType[] = ['CCTV', 'IP', 'Flock'];
const TYPE_COLOR: Record<CameraType, string> = {
  CCTV: '#2563eb',
  IP: '#16a34a',
  Flock: '#dc2626',
};
const INFO_TAGS = ['government', 'private', 'ir', 'trail'] as const;
const TAG_LABEL: Record<(typeof INFO_TAGS)[number], string> = {
  government: 'Govt.',
  private: 'Private',
  ir: 'IR',
  trail: 'Trail',
};

// Free OpenStreetMap raster tiles. Fine for a proof of concept; if usage grows,
// switch `tiles` to a self-hosted server or a free-tier key provider.
const OSM_STYLE = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      // OSM only serves up to z19; cap here so MapLibre overzooms instead of
      // requesting z20 tiles (which 400).
      maxzoom: 19,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
};

const START: [number, number] = [24.7536, 59.437]; // [lng, lat] — Tallinn
// The tag sheet covers the lower part of the screen; we pad the camera by this
// many pixels at the bottom so the pin + view wedge stay visible above it.
const SHEET_PAD = Math.round(Dimensions.get('window').height * 0.55);

type LatLng = { latitude: number; longitude: number };

const emptyTags = { government: false, private: false, ir: false, trail: false };

export default function MapScreen() {
  const { user, profile } = useAuth();
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const [cameras, setCameras] = useState<CameraDoc[]>([]);

  // Latest known device location, kept fresh by a watcher so the "my location"
  // button can recentre instantly instead of waiting for a fresh GPS fix.
  const lastLoc = useRef<[number, number] | null>(null);

  // Tag/Edit dialog state. `editingId` is null for a brand-new entry.
  const [pin, setPin] = useState<LatLng | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [type, setType] = useState<CameraType>('CCTV');
  const [bearing, setBearing] = useState(0);
  const [comment, setComment] = useState('');
  const [tags, setTags] = useState(emptyTags);
  const [vis, setVis] = useState<Visibility>('public');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    return watchVisibleCameras(user.uid, setCameras);
  }, [user]);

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

  const recentre = (center: [number, number], zoom?: number) =>
    cameraRef.current?.flyTo({ center, ...(zoom ? { zoom } : {}), duration: 500 });

  const goToMyLocation = async () => {
    // Instant path: use the cached fix from the watcher.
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
    setEditingId(null);
    setPin(coord);
    setType('CCTV');
    setBearing(0);
    setComment('');
    setTags(emptyTags);
    setVis(profile?.visibility ?? 'public');
    recentre([coord.longitude, coord.latitude]);
  };

  const openEdit = (c: CameraDoc) => {
    setEditingId(c.id!);
    setPin({ latitude: c.latitude, longitude: c.longitude });
    setType(c.type);
    setBearing(c.bearing);
    setComment(c.comment ?? '');
    setTags({ ...emptyTags, ...c.tags });
    setVis(c.visibility);
    recentre([c.longitude, c.latitude]);
  };

  const closeDialog = () => {
    setPin(null);
    setEditingId(null);
  };

  const confirm = async () => {
    if (!pin || !user || !profile || saving) return;
    setSaving(true);
    try {
      if (editingId) {
        await updateCamera(editingId, {
          type,
          bearing,
          tags,
          comment: comment.slice(0, 240),
          visibility: vis,
        });
      } else {
        await addCamera({
          ownerId: user.uid,
          type,
          latitude: pin.latitude,
          longitude: pin.longitude,
          bearing,
          tags,
          comment: comment.slice(0, 240),
          visibility: vis,
        });
      }
      closeDialog();
    } catch (e: any) {
      Alert.alert('Could not save', e.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    if (!editingId || !user || !profile) return;
    Alert.alert('Delete entry?', 'This removes the camera and its 10 XP.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          deleteCamera(editingId, user.uid, profile.teamId)
            .then(closeDialog)
            .catch((e) => Alert.alert('Could not delete', e.message)),
      },
    ]);
  };

  // All saved cameras' view wedges as one FeatureCollection (one layer colours
  // them all via the per-feature `color` property).
  const cameraFeatures = {
    type: 'FeatureCollection' as const,
    features: cameras.map((c) => {
      const f = fovGeoJSON(
        { latitude: c.latitude, longitude: c.longitude },
        c.bearing,
        TYPE_COLOR[c.type]
      );
      // Stash id/owner so a long-press can identify which entry was hit.
      return { ...f, properties: { ...f.properties, id: c.id, ownerId: c.ownerId } };
    }),
  };

  const previewFeature = pin
    ? { type: 'FeatureCollection' as const, features: [fovGeoJSON(pin, bearing, TYPE_COLOR[type])] }
    : null;

  return (
    <View style={styles.container}>
      <Map
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        // Render into a TextureView (not the default SurfaceView): a SurfaceView
        // composites in its own layer, which makes the tag sheet render behind
        // the map and leaves a black rectangle punching through other tabs.
        androidView="texture"
        mapStyle={JSON.stringify(OSM_STYLE)}
        onPress={(e: NativeSyntheticEvent<PressEvent>) => {
          if (pin) return; // ignore taps while the sheet is open
          const [lng, lat] = e.nativeEvent.lngLat;
          openNew({ latitude: lat, longitude: lng });
        }}
        onLongPress={async (e: NativeSyntheticEvent<PressEvent>) => {
          if (pin) return;
          const [x, y] = e.nativeEvent.point;
          const r = 18; // px hit-tolerance around the press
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
            if (!cam) return;
            if (cam.ownerId === user?.uid) openEdit(cam);
            else Alert.alert('Not your entry', 'You can only edit cameras you created.');
          } catch {
            // hit-testing failed — ignore the long-press
          }
        }}
      >
        <Camera ref={cameraRef} initialViewState={{ center: START, zoom: 12 }} />
        <UserLocation />

        {/* Saved camera wedges */}
        <GeoJSONSource id="cameras" data={cameraFeatures}>
          <Layer
            id="cameras-fill"
            type="fill"
            paint={{ 'fill-color': ['get', 'color'], 'fill-opacity': 0.25 }}
          />
          <Layer
            id="cameras-line"
            type="line"
            paint={{ 'line-color': ['get', 'color'], 'line-width': 1 }}
          />
        </GeoJSONSource>

        {/* Saved camera dots. Long-press the wedge to edit your own (handled by
            the map's onLongPress hit-test above). */}
        {cameras.map((c) => (
          <Marker key={c.id} lngLat={[c.longitude, c.latitude]}>
            <View style={[styles.dot, { backgroundColor: TYPE_COLOR[c.type] }]} />
          </Marker>
        ))}

        {/* Live preview of the pin being placed/edited */}
        {previewFeature && pin && (
          <>
            <GeoJSONSource id="preview" data={previewFeature}>
              <Layer
                id="preview-fill"
                type="fill"
                paint={{ 'fill-color': ['get', 'color'], 'fill-opacity': 0.4 }}
              />
              <Layer
                id="preview-line"
                type="line"
                paint={{ 'line-color': ['get', 'color'], 'line-width': 2 }}
              />
            </GeoJSONSource>
            <Marker lngLat={[pin.longitude, pin.latitude]}>
              <View style={[styles.dot, styles.dotBig, { backgroundColor: TYPE_COLOR[type] }]} />
            </Marker>
          </>
        )}
      </Map>

      {!pin && (
        <Pressable style={styles.myLocation} onPress={goToMyLocation}>
          <Ionicons name="locate" size={24} color={colors.accent} />
        </Pressable>
      )}

      {/* Tag / Edit dialog — a non-modal bottom sheet so the map above stays
          interactive and the view wedge is visible while adjusting the angle. */}
      {pin && (
        <View style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.sheetTitle}>
              {editingId ? 'Edit Camera' : 'Tag a New Camera'}
            </Text>
            <Text style={styles.coords}>
              {pin.latitude.toFixed(5)}, {pin.longitude.toFixed(5)}
            </Text>

            <Text style={styles.label}>View angle: {Math.round(bearing)}°</Text>
            <Slider
              minimumValue={0}
              maximumValue={360}
              value={bearing}
              onValueChange={setBearing}
              minimumTrackTintColor={colors.accent}
              maximumTrackTintColor="#3a3d52"
              thumbTintColor={colors.accent}
            />

            <Text style={styles.label}>Camera type</Text>
            <View style={styles.wrap}>
              {CAMERA_TYPES.map((t) => (
                <Pressable
                  key={t}
                  onPress={() => setType(t)}
                  style={[styles.chip, type === t && styles.chipOn]}
                >
                  <Text style={[styles.chipText, type === t && styles.chipTextOn]}>
                    {t.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>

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
              <Pressable style={styles.deleteBtn} onPress={remove}>
                <Text style={styles.deleteText}>Delete</Text>
              </Pressable>
            )}

            <View style={[styles.row, { marginTop: 14 }]}>
              <Pressable style={[styles.btn, styles.btnGhost]} onPress={closeDialog}>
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: '#fff' },
  dotBig: { width: 22, height: 22, borderRadius: 11 },
  myLocation: {
    position: 'absolute', right: 16, bottom: 32, width: 52, height: 52,
    borderRadius: 26, backgroundColor: colors.card, alignItems: 'center',
    justifyContent: 'center', elevation: 4, shadowOpacity: 0.3, shadowRadius: 4,
    borderWidth: 1, borderColor: colors.accent,
  },
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    backgroundColor: colors.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 20, maxHeight: '60%',
    borderTopWidth: 1, borderColor: '#23263a',
  },
  sheetTitle: { fontSize: 22, fontWeight: '800', color: colors.text },
  coords: { color: colors.placeholder, marginTop: 2, marginBottom: 6 },
  label: { fontWeight: '600', marginTop: 14, marginBottom: 6, color: colors.text },
  row: { flexDirection: 'row', gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20,
    borderWidth: 1.5, borderColor: colors.accent, backgroundColor: 'transparent',
  },
  chipOn: { backgroundColor: colors.accent },
  chipText: { fontWeight: '700', color: colors.accent },
  chipTextOn: { color: colors.onAccent },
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
});
