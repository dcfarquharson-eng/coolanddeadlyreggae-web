import { initializeApp } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-app.js";
import { getFirestore, collection, addDoc, onSnapshot, query, orderBy, limit, serverTimestamp, deleteDoc, doc } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-auth.js";

const firebaseConfig = {
    apiKey: 'AIzaSyDRWqzJSuElywTj-6Zf2ED1NuCUZNtI2bQ',
    appId: '1:605957563521:web:d2e3f4g5h6j7k8l9', // Placeholder web id, Firebase JS SDK often falls back fine with just project ID or android app ID
    messagingSenderId: '605957563521',
    projectId: 'cool-and-deadly-reggae',
    storageBucket: 'cool-and-deadly-reggae.firebasestorage.app'
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

const chatMessages = document.getElementById('chat-messages');
const chatInput = document.getElementById('chat-input');
const chatSendBtn = document.getElementById('chat-send-btn');

let currentUserUid = "";
let currentNickname = localStorage.getItem('chat_nickname') || null;
let isDJ = false; // Server-verified via Firebase Auth custom claim `dj: true` only
let lastSendAt = 0;
const MAX_MESSAGE_LEN = 500;
const SEND_COOLDOWN_MS = 2000;
let messagesListening = false;

localStorage.removeItem('chat_is_dj');

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        try {
            await signInAnonymously(auth);
        } catch (error) {
            console.error("Firebase auth error:", error);
            chatMessages.textContent = "Error: Could not connect to chat.";
        }
        return;
    }
    currentUserUid = user.uid;
    try {
        const tokenResult = await user.getIdTokenResult();
        isDJ = Boolean(tokenResult && tokenResult.claims && tokenResult.claims.dj === true);
    } catch (e) {
        isDJ = false;
    }
    if (!messagesListening) {
        messagesListening = true;
        listenForMessages();
    }
});

function promptForNickname() {
    let name = prompt("Enter your nickname to join the chat:");
    if (!name || name.trim() === "") return false;
    
    name = name.trim().slice(0, 40);
    currentNickname = name;
    localStorage.setItem('chat_nickname', currentNickname);
    return true;
}

function sendMessage() {
    const text = chatInput.value.trim();
    if (!text) return;
    if (text.length > MAX_MESSAGE_LEN) {
        alert(`Messages must be ${MAX_MESSAGE_LEN} characters or fewer.`);
        return;
    }
    const now = Date.now();
    if (now - lastSendAt < SEND_COOLDOWN_MS) return;

    if (!currentNickname) {
        if (!promptForNickname()) return;
    }

    lastSendAt = now;
    chatInput.value = "";

    addDoc(collection(db, "chat_messages"), {
        text: text,
        sender_name: currentNickname,
        sender_uid: currentUserUid,
        is_dj: isDJ === true,
        timestamp: serverTimestamp()
    }).catch(err => {
        console.error("Error sending message:", err);
        alert("Failed to send message. Please try again.");
    });
}

chatSendBtn.addEventListener('click', sendMessage);
chatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        sendMessage();
    }
});

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function listenForMessages() {
    const q = query(collection(db, "chat_messages"), orderBy("timestamp", "desc"), limit(50));
    
    onSnapshot(q, (snapshot) => {
        chatMessages.innerHTML = ""; // clear loading
        const docs = snapshot.docs.reverse(); // we want oldest at top, newest at bottom

        docs.forEach((docSnap) => {
            const data = docSnap.data();
            const isMe = data.sender_uid === currentUserUid;
            const messageIsDJ = data.is_dj;
            const docId = docSnap.id;
            
            const div = document.createElement('div');
            div.className = "message";
            div.style.marginBottom = "0.75rem";
            div.style.borderBottom = "1px solid rgba(255, 255, 255, 0.07)";
            div.style.paddingBottom = "0.6rem";
            
            let timeStr = "";
            if (data.timestamp) {
                const timestamp = data.timestamp.toDate();
                let hours = timestamp.getHours();
                const ampm = hours >= 12 ? 'PM' : 'AM';
                hours = hours % 12;
                hours = hours ? hours : 12; 
                const minutes = timestamp.getMinutes().toString().padStart(2, '0');
                timeStr = ` • ${hours}:${minutes} ${ampm}`;
            }

            const safeSender = escapeHtml(data.sender_name || 'Anonymous');
            const safeText = escapeHtml(data.text || '');

            let userHtml = "";
            if (messageIsDJ) {
                userHtml = `<span class="user" style="color: var(--gold, #f2b705); font-weight: 700;">🎤 ${safeSender}</span>`;
            } else {
                const nameColor = isMe ? 'var(--emerald-bright, #19c35c)' : 'var(--ink-soft, #c5d1c8)';
                userHtml = `<span class="user" style="color: ${nameColor}; font-weight: 700;">${isMe ? 'You' : safeSender}</span>`;
            }

            let timeHtml = `<span style="color: var(--ink-muted, #849a8c); font-size: 0.76rem; margin-left: 6px;">${timeStr}</span>`;
            let textHtml = `<span style="color: var(--ink, #f7f4ec); margin-left: 8px;">: ${safeText}</span>`;

            // DJ Delete Button
            let deleteBtnHtml = "";
            if (isDJ) {
                deleteBtnHtml = `<span style="color: #ff5c66; cursor: pointer; font-size: 0.78rem; float: right; margin-left: 10px; font-weight: 600;" data-id="${escapeHtml(docId)}" class="delete-msg-btn">Delete</span>`;
            }

            div.innerHTML = userHtml + timeHtml + textHtml + deleteBtnHtml;
            chatMessages.appendChild(div);
        });
        
        // Auto scroll to bottom
        chatMessages.scrollTop = chatMessages.scrollHeight;

        // Attach delete listeners
        if (isDJ) {
            document.querySelectorAll('.delete-msg-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const id = e.target.getAttribute('data-id');
                    if (confirm("Delete this message?")) {
                        deleteDoc(doc(db, "chat_messages", id));
                    }
                });
            });
        }
    });
}

// Allow changing nickname by clicking the input if already set
chatInput.addEventListener('dblclick', () => {
    if (confirm("Do you want to change your chat nickname?")) {
        currentNickname = null;
        isDJ = false;
        localStorage.removeItem('chat_nickname');
        localStorage.removeItem('chat_is_dj');
        promptForNickname();
    }
});
