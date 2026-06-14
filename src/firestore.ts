// src/firestore.ts
// All reads/writes to Firestore live here so screens stay clean.

import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  addDoc,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  getCountFromServer,
  onSnapshot,
  serverTimestamp,
  increment,
  arrayUnion,
  arrayRemove,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';

export const POINTS_PER_CAMERA = 10;

// ---- Types -----------------------------------------------------------------

export type CameraType = 'CCTV' | 'IP' | 'Flock';
export type Visibility = 'public' | 'private';

export type Camera = {
  id?: string;
  ownerId: string;
  type: CameraType;
  latitude: number;
  longitude: number;
  bearing: number; // degrees, 0 = North
  tags: { government: boolean; private: boolean; ir: boolean; trail: boolean };
  comment: string;
  visibility: Visibility;
  createdAt?: any;
};

export type UserProfile = {
  uid: string;
  username: string;
  usernameLower: string;
  score: number;
  visibility: Visibility;
  teamId: string | null;
  createdAt?: any;
};

export type Team = {
  id?: string;
  name: string;
  nameLower: string;
  creatorId: string;
  admins: string[];
  members: string[];
  score: number;
  createdAt?: any;
};

// ---- Users -----------------------------------------------------------------

export async function isUsernameTaken(usernameLower: string) {
  const snap = await getDoc(doc(db, 'usernames', usernameLower));
  return snap.exists();
}

export async function createUserProfile(
  uid: string,
  username: string
): Promise<void> {
  const usernameLower = username.toLowerCase();
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid), {
    uid,
    username,
    usernameLower,
    score: 0,
    visibility: 'public',
    teamId: null,
    createdAt: serverTimestamp(),
  });
  // Reserve the username so two people can't claim it.
  batch.set(doc(db, 'usernames', usernameLower), { uid });
  await batch.commit();
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? (snap.data() as UserProfile) : null;
}

export function watchUserProfile(
  uid: string,
  cb: (p: UserProfile | null) => void
) {
  return onSnapshot(doc(db, 'users', uid), (snap) =>
    cb(snap.exists() ? (snap.data() as UserProfile) : null)
  );
}

export async function updateUsername(uid: string, newUsername: string) {
  const profile = await getUserProfile(uid);
  if (!profile) throw new Error('Profile not found');
  const newLower = newUsername.toLowerCase();
  if (newLower !== profile.usernameLower && (await isUsernameTaken(newLower)))
    throw new Error('That username is taken');

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid), {
    username: newUsername,
    usernameLower: newLower,
  });
  if (newLower !== profile.usernameLower) {
    batch.delete(doc(db, 'usernames', profile.usernameLower));
    batch.set(doc(db, 'usernames', newLower), { uid });
  }
  await batch.commit();
}

export async function setVisibility(uid: string, visibility: Visibility) {
  await updateDoc(doc(db, 'users', uid), { visibility });
}

// ---- Cameras ---------------------------------------------------------------

export async function addCamera(cam: Camera) {
  const ref = await addDoc(collection(db, 'cameras'), {
    ...cam,
    createdAt: serverTimestamp(),
  });
  // Award points to the user (and their team, if any).
  await updateDoc(doc(db, 'users', cam.ownerId), {
    score: increment(POINTS_PER_CAMERA),
  });
  const profile = await getUserProfile(cam.ownerId);
  if (profile?.teamId) {
    await updateDoc(doc(db, 'teams', profile.teamId), {
      score: increment(POINTS_PER_CAMERA),
    });
  }
  return ref.id;
}

/** Edit an existing camera. Editing never changes score. */
export type CameraEdit = Pick<
  Camera,
  'type' | 'bearing' | 'tags' | 'comment' | 'visibility'
>;
export async function updateCamera(cameraId: string, fields: CameraEdit) {
  await updateDoc(doc(db, 'cameras', cameraId), { ...fields });
}

/**
 * Delete a single camera the user owns and refund its points: the entry's
 * POINTS_PER_CAMERA is removed from the owner (and their team, if any).
 */
export async function deleteCamera(
  cameraId: string,
  ownerId: string,
  teamId: string | null
) {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'cameras', cameraId));
  batch.update(doc(db, 'users', ownerId), {
    score: increment(-POINTS_PER_CAMERA),
  });
  if (teamId) {
    batch.update(doc(db, 'teams', teamId), {
      score: increment(-POINTS_PER_CAMERA),
    });
  }
  await batch.commit();
}

/**
 * Streams cameras the current user is allowed to see: all public cameras
 * plus their own private ones. (Two listeners merged client-side, because
 * Firestore can't OR across different fields in one query.)
 */
export function watchVisibleCameras(
  uid: string,
  cb: (cameras: Camera[]) => void
) {
  let publicCams: Camera[] = [];
  let myCams: Camera[] = [];
  const emit = () => {
    const byId = new Map<string, Camera>();
    [...publicCams, ...myCams].forEach((c) => byId.set(c.id!, c));
    cb([...byId.values()]);
  };

  const unsubPublic = onSnapshot(
    query(collection(db, 'cameras'), where('visibility', '==', 'public')),
    (snap) => {
      publicCams = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Camera) }));
      emit();
    }
  );
  const unsubMine = onSnapshot(
    query(collection(db, 'cameras'), where('ownerId', '==', uid)),
    (snap) => {
      myCams = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Camera) }));
      emit();
    }
  );
  return () => {
    unsubPublic();
    unsubMine();
  };
}

export async function deleteAllEntries(uid: string, teamId: string | null) {
  const snap = await getDocs(
    query(collection(db, 'cameras'), where('ownerId', '==', uid))
  );
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.delete(d.ref));
  // Refund the points those entries awarded.
  const refund = snap.size * POINTS_PER_CAMERA;
  if (refund > 0) {
    batch.update(doc(db, 'users', uid), { score: increment(-refund) });
    if (teamId) {
      batch.update(doc(db, 'teams', teamId), { score: increment(-refund) });
    }
  }
  await batch.commit();
}

// ---- Teams -----------------------------------------------------------------

export async function createTeam(uid: string, name: string) {
  const nameLower = name.toLowerCase();
  const ref = await addDoc(collection(db, 'teams'), {
    name,
    nameLower,
    creatorId: uid,
    admins: [uid],
    members: [uid],
    score: 0,
    createdAt: serverTimestamp(),
  });
  await updateDoc(doc(db, 'users', uid), { teamId: ref.id });
  return ref.id;
}

export async function getTeam(teamId: string): Promise<Team | null> {
  const snap = await getDoc(doc(db, 'teams', teamId));
  return snap.exists() ? ({ id: snap.id, ...(snap.data() as Team) }) : null;
}

export function watchTeam(teamId: string, cb: (t: Team | null) => void) {
  return onSnapshot(doc(db, 'teams', teamId), (snap) =>
    cb(snap.exists() ? ({ id: snap.id, ...(snap.data() as Team) }) : null)
  );
}

export async function renameTeam(teamId: string, name: string) {
  await updateDoc(doc(db, 'teams', teamId), {
    name,
    nameLower: name.toLowerCase(),
  });
}

export async function appointAdmin(teamId: string, memberUid: string) {
  await updateDoc(doc(db, 'teams', teamId), { admins: arrayUnion(memberUid) });
}

export async function inviteToTeam(
  teamId: string,
  teamName: string,
  invitedUsernameLower: string,
  invitedByUid: string
) {
  const unameSnap = await getDoc(doc(db, 'usernames', invitedUsernameLower));
  if (!unameSnap.exists()) throw new Error('No user with that username');
  const invitedUid = unameSnap.data().uid as string;
  // Resolve the inviter's display name so the invitee sees "X invited you…".
  const inviter = await getUserProfile(invitedByUid);
  await addDoc(collection(db, 'teamInvites'), {
    teamId,
    teamName,
    invitedUid,
    invitedByUid,
    invitedByUsername: inviter?.username ?? 'Someone',
    status: 'pending',
    createdAt: serverTimestamp(),
  });
}

export function watchMyInvites(uid: string, cb: (invites: any[]) => void) {
  return onSnapshot(
    query(
      collection(db, 'teamInvites'),
      where('invitedUid', '==', uid),
      where('status', '==', 'pending')
    ),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  );
}

export async function acceptInvite(
  inviteId: string,
  teamId: string,
  uid: string,
  myScore: number
) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'teams', teamId), {
    members: arrayUnion(uid),
    score: increment(myScore), // bring personal score into the team total
  });
  batch.update(doc(db, 'users', uid), { teamId });
  batch.update(doc(db, 'teamInvites', inviteId), { status: 'accepted' });
  await batch.commit();
}

export async function declineInvite(inviteId: string) {
  await updateDoc(doc(db, 'teamInvites', inviteId), { status: 'declined' });
}

/** Fetch the profiles of a team's members, highest score first. */
export async function getTeamMembers(
  memberUids: string[]
): Promise<UserProfile[]> {
  const profiles = await Promise.all(memberUids.map((u) => getUserProfile(u)));
  return profiles
    .filter((p): p is UserProfile => !!p)
    .sort((a, b) => b.score - a.score);
}

/** Delete a team document. Remaining members self-heal their teamId. */
export async function dissolveTeam(teamId: string) {
  await deleteDoc(doc(db, 'teams', teamId));
}

/**
 * Reset the caller's own teamId. Used for lazy reconciliation: when a team a
 * user belonged to has been dissolved, the client can't write other members'
 * docs, so each member clears their own stale teamId on next view.
 */
export async function clearMyTeam(uid: string) {
  await updateDoc(doc(db, 'users', uid), { teamId: null });
}

/**
 * Remove the current user from a team.
 * - Sole member  -> the team is dissolved.
 * - Last admin   -> admin is handed to the highest-score remaining member.
 * The member's score is subtracted from the team total, mirroring acceptInvite.
 */
export async function leaveTeam(uid: string, team: Team, myScore: number) {
  const teamId = team.id!;
  if (team.members.length <= 1) {
    await dissolveTeam(teamId);
    await updateDoc(doc(db, 'users', uid), { teamId: null });
    return;
  }

  const remaining = team.members.filter((m) => m !== uid);
  const otherAdmins = team.admins.filter((a) => a !== uid);
  let newAdmins = otherAdmins;
  if (team.admins.includes(uid) && otherAdmins.length === 0) {
    // Leaver was the last admin: promote the top-scoring remaining member.
    const profiles = await getTeamMembers(remaining);
    newAdmins = profiles.length ? [profiles[0].uid] : [];
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'teams', teamId), {
    members: remaining,
    admins: newAdmins,
    score: increment(-myScore),
  });
  batch.update(doc(db, 'users', uid), { teamId: null });
  await batch.commit();
}

// ---- Leaderboard -----------------------------------------------------------

export async function topUsers(max = 50): Promise<UserProfile[]> {
  const snap = await getDocs(
    query(collection(db, 'users'), orderBy('score', 'desc'), limit(max))
  );
  return snap.docs.map((d) => d.data() as UserProfile);
}

export async function topTeams(max = 50): Promise<Team[]> {
  const snap = await getDocs(
    query(collection(db, 'teams'), orderBy('score', 'desc'), limit(max))
  );
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Team) }));
}

/** 1-based global rank = (# of docs scoring strictly higher) + 1. */
export async function getUserGlobalRank(score: number): Promise<number> {
  const snap = await getCountFromServer(
    query(collection(db, 'users'), where('score', '>', score))
  );
  return snap.data().count + 1;
}

export async function getTeamGlobalRank(score: number): Promise<number> {
  const snap = await getCountFromServer(
    query(collection(db, 'teams'), where('score', '>', score))
  );
  return snap.data().count + 1;
}

// ---- Account deletion ------------------------------------------------------

export async function deleteAllUserData(uid: string) {
  const profile = await getUserProfile(uid);
  await deleteAllEntries(uid, profile?.teamId ?? null);
  const batch = writeBatch(db);
  if (profile) batch.delete(doc(db, 'usernames', profile.usernameLower));
  batch.delete(doc(db, 'users', uid));
  await batch.commit();
}
