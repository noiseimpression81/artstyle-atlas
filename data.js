import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  arrayUnion,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAZ14IONkR9RqEOSGedhQyR0FFf6Sfr_84",
  authDomain: "artstyles-c6b30.firebaseapp.com",
  projectId: "artstyles-c6b30",
  storageBucket: "artstyles-c6b30.firebasestorage.app",
  messagingSenderId: "593068631745",
  appId: "1:593068631745:web:dde87879a6758e96325640"
};

export const CLOUDINARY = {
  cloudName: "ioycprwv",
  uploadPreset: "DEIN_UNSIGNED_PRESET", // <-- anpassen
  folder: "pictures"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

await setPersistence(auth, browserLocalPersistence);

export const watchAuth = (cb) => onAuthStateChanged(auth, cb);
export const loginAtlas = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const logoutAtlas = () => signOut(auth);

export function watchArtstyles(onData, onError) {
  const q = query(collection(db, "artstyles"), orderBy("updatedAt", "desc"));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError
  );
}

export async function createArtstyle({ id, title, genre = "", tags = [], notes = "" }) {
  const docId =
    id ||
    `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Date.now().toString(36)}`;

  await setDoc(doc(db, "artstyles", docId), {
    title: title.trim(),
    genre: genre.trim(),
    tags,
    notes: notes.trim(),
    images: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return docId;
}

export async function seedArtstyles(starterStyles) {
  for (const style of starterStyles) {
    const ref = doc(db, "artstyles", style.id);
    await setDoc(
      ref,
      {
        title: style.title,
        genre: style.genre || "",
        tags: style.tags || [],
        notes: style.notes || "",
        images: style.images || [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
  }
}

export async function appendStyleImages(styleId, newImages) {
  await updateDoc(doc(db, "artstyles", styleId), {
    images: arrayUnion(...newImages),
    updatedAt: serverTimestamp()
  });
}

export const removeArtstyle = (styleId) => deleteDoc(doc(db, "artstyles", styleId));

export async function toWebpMax2k(file, maxEdge = 2048, quality = 0.84) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("WebP-Konvertierung fehlgeschlagen"))),
      "image/webp",
      quality
    );
  });
}

export async function uploadImagesToCloudinary(files, onProgress) {
  const capped = Array.from(files)
    .filter((f) => f.type.startsWith("image/"))
    .slice(0, 10);

  const uploaded = [];
  for (let i = 0; i < capped.length; i++) {
    const webpBlob = await toWebpMax2k(capped[i]);
    const formData = new FormData();
    formData.append("file", webpBlob, `ref_${Date.now()}_${i}.webp`);
    formData.append("upload_preset", CLOUDINARY.uploadPreset);
    formData.append("folder", CLOUDINARY.folder);

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY.cloudName}/image/upload`,
      { method: "POST", body: formData }
    );
    if (!res.ok) throw new Error(`Cloudinary Fehler (${res.status})`);
    const data = await res.json();

    uploaded.push({
      url: data.secure_url,
      publicId: data.public_id,
      width: data.width,
      height: data.height
    });
    onProgress?.(i + 1, capped.length);
  }
  return uploaded;
}