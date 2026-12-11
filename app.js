import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

// ============================================================================
// 1. FIREBASE CONFIGURATION (Replace with your Firebase Console Web App keys)
// ============================================================================
const firebaseConfig = {
  apiKey: "YOUR_FIREBASE_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_APP_ID",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

const MAX_FLASH_SECONDS = 20;
const MAX_MEDIA_BYTES = 25 * 1024 * 1024; // 25 MB Firebase Storage upload limit

// ============================================================================
// 2. APPLICATION STATE
// ============================================================================
let state = {
  currentUser: null,
  usersMap: {},
  posts: [],
  chats: [],
  activeChatId: null,
  activeChatMessages: [],
  activeTab: "feed",
  feedFilter: "all",
  searchQuery: "",
  editingBio: false,
  draftPhotoFile: null,
  draftPhotoPreview: null,
  draftFlashFile: null,
  draftFlashPreview: null,
  draftFlashDuration: null,
};

let unsubUsers = null;
let unsubPosts = null;
let unsubChats = null;
let unsubMessages = null;

// ============================================================================
// 3. HELPERS
// ============================================================================
function getUser(uid) {
  return (
    state.usersMap[uid] || {
      uid,
      name: "Gather Member",
      handle: "member",
      avatarUrl: "",
      friends: [],
      savedPosts: [],
      bio: {},
    }
  );
}

function getInitials(name) {
  return (name || "G")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

function renderAvatarHTML(user, extraClass = "") {
  if (user?.avatarUrl) {
    return `<div class="avatar ${extraClass}"><img src="${escapeHTML(user.avatarUrl)}" alt="${escapeHTML(user.name)}" /></div>`;
  }
  return `<div class="avatar ${extraClass}">${escapeHTML(getInitials(user?.name))}</div>`;
}

function formatTime(ts) {
  if (!ts) return "now";
  const ms = typeof ts.toMillis === "function" ? ts.toMillis() : Number(ts);
  const diffSec = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.floor(diffHr / 24)}d`;
}

function escapeHTML(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function uploadMediaToFirebase(file, folder) {
  const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const storageRef = ref(storage, `${folder}/${state.currentUser.uid}/${safeName}`);
  await uploadBytes(storageRef, file);
  return await getDownloadURL(storageRef);
}

// ============================================================================
// 4. DOM REFERENCES
// ============================================================================
const authView = document.getElementById("authView");
const appView = document.getElementById("appView");
const tabSignup = document.getElementById("tabSignup");
const tabLogin = document.getElementById("tabLogin");
const signupForm = document.getElementById("signupForm");
const loginForm = document.getElementById("loginForm");
const signupError = document.getElementById("signupError");
const loginError = document.getElementById("loginError");

const postTextInput = document.getElementById("postTextInput");
const charCounter = document.getElementById("charCounter");
const photoInput = document.getElementById("photoInput");
const flashVideoInput = document.getElementById("flashVideoInput");
const composerError = document.getElementById("composerError");
const mediaPreview = document.getElementById("mediaPreview");
const postVisibility = document.getElementById("postVisibility");
const publishPostBtn = document.getElementById("publishPostBtn");

const feedContainer = document.getElementById("feedContainer");
const flashContainer = document.getElementById("flashContainer");
const messagesContainer = document.getElementById("messagesContainer");
const friendsContainer = document.getElementById("friendsContainer");
const savedContainer = document.getElementById("savedContainer");
const profileContainer = document.getElementById("profileContainer");
const inlineComposer = document.getElementById("inlineComposer");
const feedFilterBar = document.getElementById("feedFilterBar");
const pageTitle = document.getElementById("pageTitle");
const searchInput = document.getElementById("searchInput");

// ============================================================================
// 5. AUTHENTICATION (FIREBASE AUTH + USER PROFILE DOC)
// ============================================================================
tabSignup.addEventListener("click", () => {
  tabSignup.classList.add("active");
  tabLogin.classList.remove("active");
  signupForm.classList.remove("hidden");
  loginForm.classList.add("hidden");
  signupError.textContent = "";
});

tabLogin.addEventListener("click", () => {
  tabLogin.classList.add("active");
  tabSignup.classList.remove("active");
  loginForm.classList.remove("hidden");
  signupForm.classList.add("hidden");
  loginError.textContent = "";
});

signupForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  signupError.textContent = "";
  const btn = document.getElementById("signupSubmitBtn");

  const name = document.getElementById("signupName").value.trim();
  const rawHandle = document.getElementById("signupHandle").value.trim().replace(/^@+/, "");
  const handle = rawHandle.toLowerCase().replace(/[^a-z0-9_]/g, "");
  const email = document.getElementById("signupEmail").value.trim();
  const password = document.getElementById("signupPassword").value;

  if (handle.length < 3) {
    signupError.textContent = "Handle must be at least 3 characters (letters, numbers, _).";
    return;
  }

  btn.disabled = true;
  btn.textContent = "Creating account...";

  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await setDoc(doc(db, "users", cred.user.uid), {
      uid: cred.user.uid,
      name,
      handle,
      email,
      avatarUrl: "",
      friends: [],
      savedPosts: [],
      bio: {
        about: "Hey there! I just joined Gather.",
        work: "",
        location: "",
        interests: "Flash Clips, Friends, Music",
        website: "",
      },
      createdAt: serverTimestamp(),
    });
    signupForm.reset();
  } catch (err) {
    signupError.textContent = err.message.replace("Firebase: ", "");
  } finally {
    btn.disabled = false;
    btn.textContent = "Join Gather Free";
  }
});

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.textContent = "";
  const btn = document.getElementById("loginSubmitBtn");
  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;

  btn.disabled = true;
  btn.textContent = "Signing in...";

  try {
    await signInWithEmailAndPassword(auth, email, password);
    loginForm.reset();
  } catch (err) {
    loginError.textContent = "Invalid email or password.";
  } finally {
    btn.disabled = false;
    btn.textContent = "Enter Gather";
  }
});

document.getElementById("logoutBtn").addEventListener("click", async () => {
  await signOut(auth);
});

onAuthStateChanged(auth, async (firebaseUser) => {
  if (!firebaseUser) {
    if (unsubUsers) unsubUsers();
    if (unsubPosts) unsubPosts();
    if (unsubChats) unsubChats();
    if (unsubMessages) unsubMessages();
    state.currentUser = null;
    authView.classList.remove("hidden");
    appView.classList.add("hidden");
    return;
  }

  // Ensure user document exists
  const userRef = doc(db, "users", firebaseUser.uid);
  const snap = await getDoc(userRef);
  if (!snap.exists()) {
    await setDoc(userRef, {
      uid: firebaseUser.uid,
      name: firebaseUser.email.split("@")[0],
      handle: firebaseUser.email.split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, ""),
      email: firebaseUser.email,
      avatarUrl: "",
      friends: [],
      savedPosts: [],
      bio: { about: "", work: "", location: "", interests: "", website: "" },
      createdAt: serverTimestamp(),
    });
  }

  startRealtimeListeners(firebaseUser.uid);
  authView.classList.add("hidden");
  appView.classList.remove("hidden");
});

// ============================================================================
// 6. FIRESTORE REAL-TIME LISTENERS
// ============================================================================
function startRealtimeListeners(uid) {
  // 1. All Users
  unsubUsers = onSnapshot(collection(db, "users"), (snapshot) => {
    const map = {};
    snapshot.forEach((d) => {
      map[d.id] = { uid: d.id, ...d.data() };
    });
    state.usersMap = map;
    state.currentUser = map[uid] || null;
    renderAppChrome();
    renderMainContent();
  });

  // 2. All Posts (Newest first)
  const postsQuery = query(collection(db, "posts"), orderBy("createdAt", "desc"));
  unsubPosts = onSnapshot(postsQuery, (snapshot) => {
    state.posts = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderMainContent();
  });

  // 3. User's Direct & Group Chats
  const chatsQuery = query(
    collection(db, "chats"),
    where("members", "array-contains", uid)
  );
  unsubChats = onSnapshot(chatsQuery, (snapshot) => {
    state.chats = snapshot.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0));

    document.getElementById("chatCountBadge").textContent = String(state.chats.length);
    if (state.activeTab === "messages") {
      renderMessagesTab();
    }
  });
}

function openChatStream(chatId) {
  state.activeChatId = chatId;
  if (unsubMessages) unsubMessages();

  const msgsQuery = query(
    collection(db, "chats", chatId, "messages"),
    orderBy("createdAt", "asc")
  );
  unsubMessages = onSnapshot(msgsQuery, (snapshot) => {
    state.activeChatMessages = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderMessagesTab();
    const stream = document.getElementById("chatMessagesStream");
    if (stream) stream.scrollTop = stream.scrollHeight;
  });
}

// ============================================================================
// 7. COMPOSER & FIREBASE STORAGE MEDIA UPLOAD
// ============================================================================
postTextInput.addEventListener("input", () => {
  charCounter.textContent = String(280 - postTextInput.value.length);
});

document.getElementById("openComposerBtn").addEventListener("click", () => {
  switchTab("feed");
  postTextInput.focus();
});

function clearDraftMedia() {
  if (state.draftPhotoPreview) URL.revokeObjectURL(state.draftPhotoPreview);
  if (state.draftFlashPreview) URL.revokeObjectURL(state.draftFlashPreview);
  state.draftPhotoFile = null;
  state.draftPhotoPreview = null;
  state.draftFlashFile = null;
  state.draftFlashPreview = null;
  state.draftFlashDuration = null;
  photoInput.value = "";
  flashVideoInput.value = "";
  composerError.textContent = "";
  mediaPreview.innerHTML = "";
  mediaPreview.classList.add("hidden");
}

function renderDraftPreview() {
  mediaPreview.innerHTML = "";
  if (state.draftPhotoPreview) {
    mediaPreview.classList.remove("hidden");
    mediaPreview.innerHTML = `
      <img src="${state.draftPhotoPreview}" alt="Selected photo preview" />
      <button type="button" class="remove-media-btn" id="removeMediaBtn">Remove</button>
    `;
  } else if (state.draftFlashPreview) {
    mediaPreview.classList.remove("hidden");
    mediaPreview.innerHTML = `
      <video src="${state.draftFlashPreview}" controls playsinline></video>
      <button type="button" class="remove-media-btn" id="removeMediaBtn">Remove (${state.draftFlashDuration}s)</button>
    `;
  } else {
    mediaPreview.classList.add("hidden");
  }

  document.getElementById("removeMediaBtn")?.addEventListener("click", clearDraftMedia);
}

photoInput.addEventListener("change", () => {
  composerError.textContent = "";
  const file = photoInput.files?.[0];
  if (!file) return;
  if (file.size > MAX_MEDIA_BYTES) {
    composerError.textContent = "Photo must be 25 MB or smaller.";
    photoInput.value = "";
    return;
  }
  clearDraftMedia();
  state.draftPhotoFile = file;
  state.draftPhotoPreview = URL.createObjectURL(file);
  renderDraftPreview();
});

flashVideoInput.addEventListener("change", () => {
  composerError.textContent = "";
  const file = flashVideoInput.files?.[0];
  if (!file) return;
  if (file.size > MAX_MEDIA_BYTES) {
    composerError.textContent = "Flash video must be 25 MB or smaller.";
    flashVideoInput.value = "";
    return;
  }

  const objectUrl = URL.createObjectURL(file);
  const tempVideo = document.createElement("video");
  tempVideo.preload = "metadata";
  tempVideo.src = objectUrl;

  tempVideo.onloadedmetadata = () => {
    const duration = tempVideo.duration;
    if (!Number.isFinite(duration) || duration <= 0) {
      URL.revokeObjectURL(objectUrl);
      composerError.textContent = "Could not read video duration.";
      flashVideoInput.value = "";
      return;
    }
    if (duration > MAX_FLASH_SECONDS) {
      URL.revokeObjectURL(objectUrl);
      composerError.textContent = `Flash clips must be ≤ 20 seconds (selected: ${duration.toFixed(1)}s).`;
      flashVideoInput.value = "";
      return;
    }
    clearDraftMedia();
    state.draftFlashFile = file;
    state.draftFlashPreview = objectUrl;
    state.draftFlashDuration = Number(duration.toFixed(1));
    renderDraftPreview();
  };

  tempVideo.onerror = () => {
    URL.revokeObjectURL(objectUrl);
    composerError.textContent = "Unsupported video format.";
    flashVideoInput.value = "";
  };
});

publishPostBtn.addEventListener("click", async () => {
  const me = state.currentUser;
  if (!me) return;

  const text = postTextInput.value.trim();
  if (!text && !state.draftPhotoFile && !state.draftFlashFile) {
    composerError.textContent = "Write something or attach a photo / 20s Flash video.";
    return;
  }

  publishPostBtn.disabled = true;
  publishPostBtn.textContent = "Uploading...";
  composerError.textContent = "";

  try {
    let photoUrl = null;
    let flashVideoUrl = null;

    if (state.draftPhotoFile) {
      photoUrl = await uploadMediaToFirebase(state.draftPhotoFile, "posts/photos");
    } else if (state.draftFlashFile) {
      flashVideoUrl = await uploadMediaToFirebase(state.draftFlashFile, "posts/flash");
    }

    await addDoc(collection(db, "posts"), {
      authorId: me.uid,
      text,
      photoUrl,
      flashVideoUrl,
      flashDuration: state.draftFlashDuration || null,
      visibility: postVisibility.value,
      createdAt: serverTimestamp(),
      likes: [],
      comments: [],
    });

    postTextInput.value = "";
    charCounter.textContent = "280";
    clearDraftMedia();
  } catch (err) {
    composerError.textContent = "Upload failed: " + err.message;
  } finally {
    publishPostBtn.disabled = false;
    publishPostBtn.textContent = "Post";
  }
});

// ============================================================================
// 8. SOCIAL ACTIONS (FRIENDS, LIKES, COMMENTS, BOOKMARKS, DELETE)
// ============================================================================
async function toggleFriend(targetUid) {
  const me = state.currentUser;
  if (!me || me.uid === targetUid) return;

  const myRef = doc(db, "users", me.uid);
  const targetRef = doc(db, "users", targetUid);
  const isFriend = (me.friends || []).includes(targetUid);

  if (isFriend) {
    await updateDoc(myRef, { friends: arrayRemove(targetUid) });
    await updateDoc(targetRef, { friends: arrayRemove(me.uid) });
  } else {
    await updateDoc(myRef, { friends: arrayUnion(targetUid) });
    await updateDoc(targetRef, { friends: arrayUnion(me.uid) });
  }
}

async function toggleLike(post) {
  const me = state.currentUser;
  if (!me) return;
  const postRef = doc(db, "posts", post.id);
  const liked = (post.likes || []).includes(me.uid);

  await updateDoc(postRef, {
    likes: liked ? arrayRemove(me.uid) : arrayUnion(me.uid),
  });
}

async function toggleSavePost(postId) {
  const me = state.currentUser;
  if (!me) return;
  const userRef = doc(db, "users", me.uid);
  const isSaved = (me.savedPosts || []).includes(postId);

  await updateDoc(userRef, {
    savedPosts: isSaved ? arrayRemove(postId) : arrayUnion(postId),
  });
}

async function addComment(postId, text) {
  const me = state.currentUser;
  if (!me || !text.trim()) return;
  const postRef = doc(db, "posts", postId);

  await updateDoc(postRef, {
    comments: arrayUnion({
      id: `c_${Date.now()}`,
      authorId: me.uid,
      text: text.trim(),
      createdAt: Date.now(),
    }),
  });
}

async function deletePost(postId) {
  if (!confirm("Delete this post permanently?")) return;
  await deleteDoc(doc(db, "posts", postId));
}

// ============================================================================
// 9. PRIVATE CHATS & GROUP CREATION
// ============================================================================
async function startPrivateChat(friendUid) {
  const me = state.currentUser;
  if (!me) return;

  // Check if a 1-on-1 DM already exists
  const existing = state.chats.find(
    (c) => !c.isGroup && c.members.length === 2 && c.members.includes(friendUid)
  );

  if (existing) {
    switchTab("messages");
    openChatStream(existing.id);
    return;
  }

  const chatDoc = await addDoc(collection(db, "chats"), {
    isGroup: false,
    name: "",
    members: [me.uid, friendUid],
    createdBy: me.uid,
    updatedAt: serverTimestamp(),
    lastMessage: "Say hello!",
  });

  switchTab("messages");
  openChatStream(chatDoc.id);
}

const groupModal = document.getElementById("groupModal");
document.getElementById("closeGroupModalBtn").addEventListener("click", () => {
  groupModal.classList.add("hidden");
});

function openCreateGroupModal() {
  const me = state.currentUser;
  const listEl = document.getElementById("groupMembersChecklist");
  const friends = (me.friends || []).map((id) => getUser(id));

  if (!friends.length) {
    listEl.innerHTML = `<span class="post-time">Add friends first to create a group!</span>`;
  } else {
    listEl.innerHTML = friends
      .map(
        (f) => `
        <label class="check-row">
          <input type="checkbox" value="${f.uid}" />
          <span>${escapeHTML(f.name)} (@${escapeHTML(f.handle)})</span>
        </label>
      `
      )
      .join("");
  }

  document.getElementById("groupModalError").textContent = "";
  groupModal.classList.remove("hidden");
}

document.getElementById("createGroupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const me = state.currentUser;
  const name = document.getElementById("groupNameInput").value.trim();
  const selected = Array.from(
    document.querySelectorAll("#groupMembersChecklist input:checked")
  ).map((cb) => cb.value);

  if (selected.length < 1) {
    document.getElementById("groupModalError").textContent = "Select at least 1 friend.";
    return;
  }

  const members = Array.from(new Set([me.uid, ...selected]));
  const chatDoc = await addDoc(collection(db, "chats"), {
    isGroup: true,
    name,
    members,
    createdBy: me.uid,
    updatedAt: serverTimestamp(),
    lastMessage: `${me.name} created group "${name}"`,
  });

  document.getElementById("groupNameInput").value = "";
  groupModal.classList.add("hidden");
  openChatStream(chatDoc.id);
});

async function sendChatMessage(chatId, text) {
  const me = state.currentUser;
  if (!me || !text.trim()) return;

  await addDoc(collection(db, "chats", chatId, "messages"), {
    senderId: me.uid,
    text: text.trim(),
    createdAt: serverTimestamp(),
  });

  await updateDoc(doc(db, "chats", chatId), {
    lastMessage: text.trim(),
    updatedAt: serverTimestamp(),
  });
}

// ============================================================================
// 10. RENDERING VIEWS
// ============================================================================
function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll(".nav-item, .mobile-nav-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });
  renderMainContent();
}

document.querySelectorAll(".nav-item, .mobile-nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

document.querySelectorAll(".seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.feedFilter = btn.dataset.filter;
    document.querySelectorAll(".seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.filter === state.feedFilter);
    });
    renderFeed();
  });
});

searchInput.addEventListener("input", () => {
  state.searchQuery = searchInput.value.trim().toLowerCase();
  renderMainContent();
});

function canViewPost(post, me) {
  if (post.authorId === me.uid) return true;
  if (post.visibility === "public") return true;
  return (me.friends || []).includes(post.authorId);
}

function matchesSearch(post) {
  if (!state.searchQuery) return true;
  const author = getUser(post.authorId);
  return (
    (post.text || "").toLowerCase().includes(state.searchQuery) ||
    (author.name || "").toLowerCase().includes(state.searchQuery) ||
    (author.handle || "").toLowerCase().includes(state.searchQuery)
  );
}

function renderPostCard(post, me) {
  const author = getUser(post.authorId);
  const liked = (post.likes || []).includes(me.uid);
  const saved = (me.savedPosts || []).includes(post.id);
  const isFlash = Boolean(post.flashVideoUrl);
  const isMine = post.authorId === me.uid;

  const mediaHTML = post.flashVideoUrl
    ? `<div class="post-media"><video src="${post.flashVideoUrl}" controls loop playsinline></video></div>`
    : post.photoUrl
    ? `<div class="post-media"><img src="${post.photoUrl}" alt="Post attachment" /></div>`
    : "";

  const commentsHTML = (post.comments || [])
    .map((c) => {
      const cAuthor = getUser(c.authorId);
      return `<div class="comment-item"><strong>${escapeHTML(cAuthor.name)}</strong> <span class="post-time">@${escapeHTML(cAuthor.handle)}</span>: ${escapeHTML(c.text)}</div>`;
    })
    .join("");

  return `
    <article class="post-card">
      <div class="post-header">
        <div class="post-author-wrap">
          ${renderAvatarHTML(author)}
          <div>
            <span class="post-author-name">${escapeHTML(author.name)}</span>
            <span class="post-handle">@${escapeHTML(author.handle)}</span>
            <span class="post-time">· ${formatTime(post.createdAt)}</span>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          ${isFlash ? `<span class="tag-chip flash">Flash ${post.flashDuration}s</span>` : ""}
          ${post.visibility === "friends" ? `<span class="tag-chip">Friends</span>` : ""}
          ${isMine ? `<button type="button" class="btn btn-danger-ghost btn-sm" data-delete="${post.id}">Delete</button>` : ""}
        </div>
      </div>

      ${post.text ? `<p class="post-text">${escapeHTML(post.text)}</p>` : ""}
      ${mediaHTML}

      <div class="post-actions">
        <button type="button" class="action-btn ${liked ? "liked" : ""}" data-like="${post.id}">
          ${liked ? "♥" : "♡"} ${(post.likes || []).length}
        </button>
        <span class="post-time">💬 ${(post.comments || []).length}</span>
        <button type="button" class="action-btn ${saved ? "saved" : ""}" data-save="${post.id}">
          ${saved ? "★ Saved" : "☆ Save"}
        </button>
      </div>

      <div class="comments-box">
        ${commentsHTML}
        <form class="comment-form" data-comment-form="${post.id}">
          <input type="text" placeholder="Write a reply..." maxlength="180" required />
          <button type="submit" class="btn btn-ghost btn-sm">Reply</button>
        </form>
      </div>
    </article>
  `;
}

function bindPostEvents(container) {
  container.querySelectorAll("[data-like]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const post = state.posts.find((p) => p.id === btn.dataset.like);
      if (post) toggleLike(post);
    });
  });

  container.querySelectorAll("[data-save]").forEach((btn) => {
    btn.addEventListener("click", () => toggleSavePost(btn.dataset.save));
  });

  container.querySelectorAll("[data-delete]").forEach((btn) => {
    btn.addEventListener("click", () => deletePost(btn.dataset.delete));
  });

  container.querySelectorAll("[data-comment-form]").forEach((form) => {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = form.querySelector("input");
      addComment(form.dataset.commentForm, input.value);
      input.value = "";
    });
  });
}

function renderFeed() {
  const me = state.currentUser;
  if (!me) return;

  const visible = state.posts.filter((p) => {
    if (!canViewPost(p, me) || !matchesSearch(p)) return false;
    if (state.feedFilter === "friends") {
      return (me.friends || []).includes(p.authorId) || p.authorId === me.uid;
    }
    if (state.feedFilter === "flash") return Boolean(p.flashVideoUrl);
    return true;
  });

  feedContainer.innerHTML = visible.length
    ? visible.map((p) => renderPostCard(p, me)).join("")
    : `<div class="empty-state">No posts on Gather match this filter yet. Share the first update above!</div>`;

  bindPostEvents(feedContainer);
}

function renderSavedTab() {
  const me = state.currentUser;
  if (!me) return;

  const savedList = state.posts.filter((p) => (me.savedPosts || []).includes(p.id));
  savedContainer.innerHTML = savedList.length
    ? savedList.map((p) => renderPostCard(p, me)).join("")
    : `<div class="empty-state">No saved posts yet. Click "☆ Save" on any post to bookmark it here.</div>`;

  bindPostEvents(savedContainer);
}

function renderFlashTab() {
  const me = state.currentUser;
  if (!me) return;

  const flashPosts = state.posts.filter(
    (p) => Boolean(p.flashVideoUrl) && canViewPost(p, me) && matchesSearch(p)
  );

  if (!flashPosts.length) {
    flashContainer.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">No 20s Flash clips yet. Upload one from the Home Feed!</div>`;
    return;
  }

  flashContainer.innerHTML = flashPosts
    .map((post) => {
      const author = getUser(post.authorId);
      return `
        <article class="flash-card">
          <video src="${post.flashVideoUrl}" controls loop muted playsinline></video>
          <div class="flash-card-meta">
            <div><strong>${escapeHTML(author.name)}</strong> <span class="post-handle">@${escapeHTML(author.handle)}</span></div>
            <div class="post-time">Flash · ${post.flashDuration}s / 20s max</div>
            ${post.text ? `<p style="margin:6px 0 0;font-size:0.86rem;">${escapeHTML(post.text)}</p>` : ""}
          </div>
        </article>
      `;
    })
    .join("");
}

function renderMessagesTab() {
  const me = state.currentUser;
  if (!me) return;

  const threadsHTML = state.chats
    .map((chat) => {
      let title = chat.name;
      let avatarHTML = `<div class="avatar">👥</div>`;

      if (!chat.isGroup) {
        const otherId = chat.members.find((id) => id !== me.uid) || me.uid;
        const other = getUser(otherId);
        title = other.name;
        avatarHTML = renderAvatarHTML(other);
      }

      return `
        <button type="button" class="thread-item ${chat.id === state.activeChatId ? "active" : ""}" data-chat-id="${chat.id}">
          ${avatarHTML}
          <div style="min-width:0;">
            <div class="user-mini-name">${escapeHTML(title)}</div>
            <div class="user-mini-handle">${escapeHTML(chat.lastMessage || "")}</div>
          </div>
        </button>
      `;
    })
    .join("");

  const activeChat = state.chats.find((c) => c.id === state.activeChatId);
  let chatWindowHTML = `<div class="empty-state" style="margin:auto;">Select a friend or group chat on the left, or create a new group.</div>`;

  if (activeChat) {
    let headerTitle = activeChat.name;
    let subtitle = `${activeChat.members.length} members`;

    if (!activeChat.isGroup) {
      const otherId = activeChat.members.find((id) => id !== me.uid) || me.uid;
      const other = getUser(otherId);
      headerTitle = other.name;
      subtitle = `@${other.handle}`;
    }

    const msgsHTML = state.activeChatMessages
      .map((m) => {
        const isMine = m.senderId === me.uid;
        const sender = getUser(m.senderId);
        return `
          <div class="msg-bubble ${isMine ? "mine" : ""}">
            ${!isMine && activeChat.isGroup ? `<div class="msg-meta">${escapeHTML(sender.name)}</div>` : ""}
            <div>${escapeHTML(m.text)}</div>
          </div>
        `;
      })
      .join("");

    chatWindowHTML = `
      <div class="chat-header">
        <div>
          <strong>${escapeHTML(headerTitle)}</strong>
          <div class="post-time">${escapeHTML(subtitle)}</div>
        </div>
      </div>
      <div id="chatMessagesStream" class="chat-messages-stream">
        ${msgsHTML || `<div class="post-time" style="text-align:center;">Start the conversation!</div>`}
      </div>
      <form id="chatSendForm" class="chat-input-bar">
        <input type="text" id="chatMessageInput" placeholder="Message ${escapeHTML(headerTitle)}..." maxlength="500" required />
        <button type="submit" class="btn btn-primary btn-sm">Send</button>
      </form>
    `;
  }

  messagesContainer.innerHTML = `
    <div class="chat-sidebar">
      <button type="button" id="newGroupBtn" class="btn btn-secondary btn-sm btn-full">+ New Group</button>
      <div class="chat-thread-list">
        ${threadsHTML || `<p class="post-time">No chats yet. Go to Friends to message someone!</p>`}
      </div>
    </div>
    <div class="chat-window">
      ${chatWindowHTML}
    </div>
  `;

  document.getElementById("newGroupBtn")?.addEventListener("click", openCreateGroupModal);
  messagesContainer.querySelectorAll("[data-chat-id]").forEach((btn) => {
    btn.addEventListener("click", () => openChatStream(btn.dataset.chatId));
  });

  document.getElementById("chatSendForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = document.getElementById("chatMessageInput");
    const txt = input.value;
    input.value = "";
    await sendChatMessage(activeChat.id, txt);
  });
}

function renderFriendsTab() {
  const me = state.currentUser;
  if (!me) return;

  const allUsers = Object.values(state.usersMap).filter((u) => u.uid !== me.uid);
  const friends = allUsers.filter((u) => (me.friends || []).includes(u.uid));
  const others = allUsers.filter(
    (u) =>
      !(me.friends || []).includes(u.uid) &&
      (!state.searchQuery ||
        u.name.toLowerCase().includes(state.searchQuery) ||
        u.handle.toLowerCase().includes(state.searchQuery))
  );

  const friendsHTML = friends.length
    ? friends
        .map(
          (u) => `
          <div class="person-card">
            <div class="post-author-wrap">
              ${renderAvatarHTML(u)}
              <div>
                <div class="post-author-name">${escapeHTML(u.name)}</div>
                <div class="post-handle">@${escapeHTML(u.handle)}</div>
              </div>
            </div>
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn btn-primary btn-sm" data-dm="${u.uid}">Message</button>
              <button type="button" class="btn btn-ghost btn-sm" data-friend-toggle="${u.uid}">Unfriend</button>
            </div>
          </div>
        `
        )
        .join("")
    : `<p class="post-time">No friends added yet.</p>`;

  const discoverHTML = others.length
    ? others
        .map(
          (u) => `
          <div class="person-card">
            <div class="post-author-wrap">
              ${renderAvatarHTML(u)}
              <div>
                <div class="post-author-name">${escapeHTML(u.name)}</div>
                <div class="post-handle">@${escapeHTML(u.handle)}</div>
              </div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-friend-toggle="${u.uid}">+ Add Friend</button>
          </div>
        `
        )
        .join("")
    : `<p class="post-time">No new people to discover right now.</p>`;

  friendsContainer.innerHTML = `
    <div class="section-block">
      <h2>Your Friends (${friends.length})</h2>
      ${friendsHTML}
    </div>
    <div class="section-block">
      <h2>Discover People on Gather</h2>
      ${discoverHTML}
    </div>
  `;

  friendsContainer.querySelectorAll("[data-friend-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => toggleFriend(btn.dataset.friendToggle));
  });
  friendsContainer.querySelectorAll("[data-dm]").forEach((btn) => {
    btn.addEventListener("click", () => startPrivateChat(btn.dataset.dm));
  });
}

function renderProfileTab() {
  const me = state.currentUser;
  if (!me) return;

  const myPosts = state.posts.filter((p) => p.authorId === me.uid);
  const myFlashCount = myPosts.filter((p) => Boolean(p.flashVideoUrl)).length;
  const bio = me.bio || {};
  const interestTags = (bio.interests || "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  const bioEditorHTML = state.editingBio
    ? `
      <form id="bioEditorForm" class="bio-editor-box auth-form">
        <label class="field">
          <span>About Me</span>
          <textarea id="bioAboutInput" rows="2" maxlength="220">${escapeHTML(bio.about || "")}</textarea>
        </label>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <label class="field">
            <span>Work / Education</span>
            <input type="text" id="bioWorkInput" value="${escapeHTML(bio.work || "")}" placeholder="Product Designer" />
          </label>
          <label class="field">
            <span>Location</span>
            <input type="text" id="bioLocationInput" value="${escapeHTML(bio.location || "")}" placeholder="San Francisco, CA" />
          </label>
        </div>
        <label class="field">
          <span>Interests (comma-separated)</span>
          <input type="text" id="bioInterestsInput" value="${escapeHTML(bio.interests || "")}" placeholder="Photography, Coffee, Tech" />
        </label>
        <label class="field">
          <span>Website / Link</span>
          <input type="url" id="bioWebsiteInput" value="${escapeHTML(bio.website || "")}" placeholder="https://..." />
        </label>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button type="button" id="cancelBioBtn" class="btn btn-ghost btn-sm">Cancel</button>
          <button type="submit" class="btn btn-primary btn-sm">Save Biography</button>
        </div>
      </form>
    `
    : `
      <div class="bio-segments-grid">
        <div class="bio-segment-card full-span">
          <div class="bio-segment-label">About Me</div>
          <div class="bio-segment-value">${escapeHTML(bio.about || "Tell Gather about yourself...")}</div>
        </div>
        <div class="bio-segment-card">
          <div class="bio-segment-label">Work & School</div>
          <div class="bio-segment-value">${escapeHTML(bio.work || "Not added yet")}</div>
        </div>
        <div class="bio-segment-card">
          <div class="bio-segment-label">Location</div>
          <div class="bio-segment-value">${escapeHTML(bio.location || "Not added yet")}</div>
        </div>
        <div class="bio-segment-card">
          <div class="bio-segment-label">Website</div>
          <div class="bio-segment-value">${
            bio.website
              ? `<a href="${escapeHTML(bio.website)}" target="_blank" rel="noopener">${escapeHTML(bio.website)}</a>`
              : "Not added yet"
          }</div>
        </div>
        <div class="bio-segment-card">
          <div class="bio-segment-label">Interests</div>
          <div class="interest-chips">
            ${
              interestTags.length
                ? interestTags.map((t) => `<span class="interest-chip">${escapeHTML(t)}</span>`).join("")
                : `<span class="post-time">No interests added</span>`
            }
          </div>
        </div>
      </div>
    `;

  profileContainer.innerHTML = `
    <div class="profile-banner">
      <div class="profile-identity">
        <label class="avatar-upload-wrap" title="Click to change profile picture">
          ${renderAvatarHTML(me, "avatar-lg")}
          <span class="avatar-edit-badge">Edit</span>
          <input type="file" id="avatarFileInput" accept="image/*" hidden />
        </label>
        <div>
          <h2 style="margin:0;">${escapeHTML(me.name)}</h2>
          <div class="post-handle">@${escapeHTML(me.handle)}</div>
          <div class="profile-stats">
            <span><strong>${myPosts.length}</strong> Posts</span>
            <span><strong>${myFlashCount}</strong> Flash</span>
            <span><strong>${(me.friends || []).length}</strong> Friends</span>
          </div>
        </div>
      </div>
      <button type="button" id="toggleEditBioBtn" class="btn btn-secondary btn-sm">
        ${state.editingBio ? "Close Editor" : "Edit Bio"}
      </button>
    </div>

    ${bioEditorHTML}

    <h3 style="margin:0 0 10px;">Your Posts</h3>
    <div>
      ${
        myPosts.length
          ? myPosts.map((p) => renderPostCard(p, me)).join("")
          : `<div class="empty-state">You haven't posted yet.</div>`
      }
    </div>
  `;

  // Profile Picture Upload
  document.getElementById("avatarFileInput")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await uploadMediaToFirebase(file, "avatars");
    await updateDoc(doc(db, "users", me.uid), { avatarUrl: url });
  });

  // Bio Editor Toggle & Submit
  document.getElementById("toggleEditBioBtn")?.addEventListener("click", () => {
    state.editingBio = !state.editingBio;
    renderProfileTab();
  });

  document.getElementById("cancelBioBtn")?.addEventListener("click", () => {
    state.editingBio = false;
    renderProfileTab();
  });

  document.getElementById("bioEditorForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await updateDoc(doc(db, "users", me.uid), {
      bio: {
        about: document.getElementById("bioAboutInput").value.trim(),
        work: document.getElementById("bioWorkInput").value.trim(),
        location: document.getElementById("bioLocationInput").value.trim(),
        interests: document.getElementById("bioInterestsInput").value.trim(),
        website: document.getElementById("bioWebsiteInput").value.trim(),
      },
    });
    state.editingBio = false;
  });

  bindPostEvents(profileContainer);
}

function renderAppChrome() {
  const me = state.currentUser;
  if (!me) return;

  document.getElementById("friendCountBadge").textContent = String((me.friends || []).length);

  const composerAvatar = document.getElementById("composerAvatar");
  composerAvatar.innerHTML = me.avatarUrl
    ? `<img src="${escapeHTML(me.avatarUrl)}" alt="${escapeHTML(me.name)}" />`
    : escapeHTML(getInitials(me.name));

  document.getElementById("currentUserMini").innerHTML = `
    ${renderAvatarHTML(me)}
    <div class="user-mini-text">
      <div class="user-mini-name">${escapeHTML(me.name)}</div>
      <div class="user-mini-handle">@${escapeHTML(me.handle)}</div>
    </div>
  `;

  // Right Sidebar People
  const sidebarList = document.getElementById("suggestedFriendsList");
  const candidates = Object.values(state.usersMap).filter((u) => u.uid !== me.uid).slice(0, 5);
  sidebarList.innerHTML = candidates
    .map((u) => {
      const isFriend = (me.friends || []).includes(u.uid);
      return `
        <div class="person-card" style="margin-bottom:0;padding:8px 10px;">
          <div class="post-author-wrap">
            ${renderAvatarHTML(u)}
            <div style="min-width:0;">
              <div class="user-mini-name">${escapeHTML(u.name)}</div>
              <div class="user-mini-handle">@${escapeHTML(u.handle)}</div>
            </div>
          </div>
          <button type="button" class="btn ${isFriend ? "btn-ghost" : "btn-secondary"} btn-sm" data-side-friend="${u.uid}">
            ${isFriend ? "Friends" : "Add"}
          </button>
        </div>
      `;
    })
    .join("");

  sidebarList.querySelectorAll("[data-side-friend]").forEach((btn) => {
    btn.addEventListener("click", () => toggleFriend(btn.dataset.sideFriend));
  });
}

function renderMainContent() {
  if (!state.currentUser) return;

  feedContainer.classList.add("hidden");
  flashContainer.classList.add("hidden");
  messagesContainer.classList.add("hidden");
  friendsContainer.classList.add("hidden");
  savedContainer.classList.add("hidden");
  profileContainer.classList.add("hidden");

  const isFeed = state.activeTab === "feed";
  inlineComposer.classList.toggle("hidden", !isFeed);
  feedFilterBar.classList.toggle("hidden", !isFeed);

  if (state.activeTab === "feed") {
    pageTitle.textContent = "Home Feed";
    feedContainer.classList.remove("hidden");
    renderFeed();
  } else if (state.activeTab === "flash") {
    pageTitle.textContent = "Flash · 20s Videos";
    flashContainer.classList.remove("hidden");
    renderFlashTab();
  } else if (state.activeTab === "messages") {
    pageTitle.textContent = "Private & Group Chats";
    messagesContainer.classList.remove("hidden");
    renderMessagesTab();
  } else if (state.activeTab === "friends") {
    pageTitle.textContent = "Friends";
    friendsContainer.classList.remove("hidden");
    renderFriendsTab();
  } else if (state.activeTab === "saved") {
    pageTitle.textContent = "Saved Posts";
    savedContainer.classList.remove("hidden");
    renderSavedTab();
  } else if (state.activeTab === "profile") {
    pageTitle.textContent = "Profile";
    profileContainer.classList.remove("hidden");
    renderProfileTab();
  }
}
