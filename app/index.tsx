// app/index.tsx
// Entry route. The root layout redirects away from here based on auth,
// so this only ever flashes briefly.
import { Redirect } from 'expo-router';
export default function Index() {
  return <Redirect href="/(tabs)/map" />;
}
