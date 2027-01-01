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
  deleteField,
  onSnapshot,
  query,
  orderBy,
  runTransaction,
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
  uploadPreset: "artstyle-upload",
  folder: "pictures"
};

export const MAX_STYLE_IMAGES = 50;

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Session dauerhaft auf Windows 11 & Android halten
await setPersistence(auth, browserLocalPersistence);

export function watchAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export function loginAtlas(email, password) {
  return signInWithEmailAndPassword(auth, email, password);
}

export function logoutAtlas() {
  return signOut(auth);
}

// Live-sync all art styles across devices.
export function watchArtstyles(onData, onError) {
  const q = query(collection(db, "artstyles"), orderBy("updatedAt", "desc"));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      onData(items);
    },
    onError
  );
}

export function watchArtBible(onData, onError) {
  const q = query(collection(db, "artbible"), orderBy("updatedAt", "desc"));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError
  );
}

export async function createArtBibleItem({ title, category, tags = [], notes = "" }) {
  const docId = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Date.now().toString(36)}`;
  await setDoc(doc(db, "artbible", docId), {
    title: title.trim(),
    category,
    tags,
    notes: notes.trim(),
    images: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return docId;
}

export async function updateArtBibleItem(itemId, { title, category, tags = [], notes = "" }) {
  await updateDoc(doc(db, "artbible", itemId), {
    title: title.trim(),
    category,
    tags,
    notes: notes.trim(),
    updatedAt: serverTimestamp()
  });
}

export async function removeArtBibleItem(itemId) {
  return deleteDoc(doc(db, "artbible", itemId));
}

export async function appendArtBibleImages(itemId, newImages) {
  const ref = doc(db, "artbible", itemId);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error("Art Bible entry not found.");

    const data = snapshot.data();
    const currentImages = Array.isArray(data.images) ? [...data.images] : [];
    if (currentImages.length + newImages.length > MAX_STYLE_IMAGES) {
      throw new Error(`An entry can contain at most ${MAX_STYLE_IMAGES} images.`);
    }

    transaction.update(ref, {
      images: [...currentImages, ...newImages],
      updatedAt: serverTimestamp()
    });
  });
}

export async function removeArtBibleImage(itemId, imageIdentity) {
  const ref = doc(db, "artbible", itemId);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error("Art Bible entry not found.");

    const data = snapshot.data();
    const currentImages = Array.isArray(data.images) ? [...data.images] : [];
    const imageIndex = currentImages.findIndex((storedImage) => {
      const identity = typeof storedImage === "string" ? storedImage : storedImage?.publicId || storedImage?.url;
      return identity === imageIdentity;
    });
    if (imageIndex < 0) throw new Error("Image reference not found.");

    currentImages.splice(imageIndex, 1);
    transaction.update(ref, {
      images: currentImages,
      updatedAt: serverTimestamp()
    });
  });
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
  const ref = doc(db, "artstyles", styleId);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error("Art style not found.");

    const data = snapshot.data();
    const currentImages =
      Array.isArray(data.images) && data.images.length ? data.images : data.image ? [data.image] : [];
    if (currentImages.length + newImages.length > MAX_STYLE_IMAGES) {
      throw new Error(`A style can contain at most ${MAX_STYLE_IMAGES} images.`);
    }

    transaction.update(ref, {
      images: [...currentImages, ...newImages],
      image: deleteField(),
      updatedAt: serverTimestamp()
    });
  });
}

export async function removeStyleImage(styleId, imageIdentity) {
  const ref = doc(db, "artstyles", styleId);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error("Art style not found.");

    const data = snapshot.data();
    const currentImages =
      Array.isArray(data.images) && data.images.length ? [...data.images] : data.image ? [data.image] : [];
    const imageIndex = currentImages.findIndex((storedImage) => {
      const identity =
        typeof storedImage === "string" ? storedImage : storedImage?.publicId || storedImage?.url;
      return identity === imageIdentity;
    });
    if (imageIndex < 0) throw new Error("Image reference not found.");

    currentImages.splice(imageIndex, 1);
    transaction.update(ref, {
      images: currentImages,
      image: deleteField(),
      updatedAt: serverTimestamp()
    });
  });
}

export async function updateArtstyle(styleId, { title, genre = "", tags = [], notes = "" }) {
  const ref = doc(db, "artstyles", styleId);
  await updateDoc(ref, {
    title: title.trim(),
    genre: genre.trim(),
    tags,
    notes: notes.trim(),
    updatedAt: serverTimestamp()
  });
}

export async function removeArtstyle(styleId) {
  return deleteDoc(doc(db, "artstyles", styleId));
}

// Client-seitiger Resize auf max. 2048px + WebP-Kompression
export async function toWebpMax2k(file, maxEdge = 2048, quality = 0.84) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("WebP conversion failed"))),
      "image/webp",
      quality
    );
  });
}

// Batch-Upload zu Cloudinary (ohne Git-Commit)
export async function uploadImagesToCloudinary(files, onProgress) {
  const cappedFiles = Array.from(files)
    .filter((f) => f.type.startsWith("image/"))
    .slice(0, MAX_STYLE_IMAGES);
  const uploaded = [];

  for (let i = 0; i < cappedFiles.length; i++) {
    const webpBlob = await toWebpMax2k(cappedFiles[i]);
    const formData = new FormData();
    formData.append("file", webpBlob, `ref_${Date.now()}_${i}.webp`);
    formData.append("upload_preset", CLOUDINARY.uploadPreset);
    formData.append("folder", CLOUDINARY.folder);

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY.cloudName}/image/upload`,
      { method: "POST", body: formData }
    );
    if (!res.ok) {
      throw new Error(`Cloudinary upload failed (${res.status})`);
    }
    const data = await res.json();
    uploaded.push({
      url: data.secure_url,
      publicId: data.public_id,
      width: data.width,
      height: data.height
    });

    onProgress?.(i + 1, cappedFiles.length);
  }

  return uploaded;
}