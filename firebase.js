
/* =========================================
   WORD SWITCH - FIREBASE ENGINE
   VERSION 2.0
========================================= */

import { initializeApp } from
"https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
  getAuth,
  signInAnonymously
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  getDatabase,
  ref,
  get,
  runTransaction,
  onValue
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

/* =========================================
   FIREBASE CONFIGURATION
========================================= */

const firebaseConfig = {
  apiKey: "AIzaSyAV1vyRg1N8a7uSm3YsAeXkUTD7Ykc1-QY",
  authDomain: "word-switch-e6aca.firebaseapp.com",
  databaseURL: "https://word-switch-e6aca-default-rtdb.firebaseio.com",
  projectId: "word-switch-e6aca",
  storageBucket: "word-switch-e6aca.firebasestorage.app",
  messagingSenderId: "59782498384",
  appId: "1:59782498384:web:ab362349063cca6fcde955"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

/* =========================================
   GLOBAL STATE
========================================= */

let currentRoom = null;
let currentRole = null;
let roomListener = null;

const SESSION_KEY = "wordSwitchRoomSession";

/* =========================================
   DISPLAY MESSAGES
========================================= */

function setConnectionStatus(message) {
  const element = document.getElementById("connectionStatus");
  if (element) element.textContent = message;
}

function showRoomStatus(message) {
  const element = document.getElementById("roomMessage");
  if (element) element.textContent = message;
}

function saveSession(code, role) {
  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ code, role })
  );
}

function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

function stopRoomListener() {
  if (roomListener) {
    roomListener();
    roomListener = null;
  }
}

/* =========================================
   AUTHENTICATION
========================================= */

// Reuse the existing anonymous user when available.
// Only create a new anonymous account when necessary.

const authReady = auth.currentUser
  ? Promise.resolve({ user: auth.currentUser })
  : signInAnonymously(auth);

authReady.then(result => {
  console.log("Firebase user ready:", result.user.uid);

  setConnectionStatus("Firebase connected");

  restoreSession();

}).catch(error => {
  console.error("Authentication error:", error);

  setConnectionStatus("Firebase connection failed");

  showRoomStatus(
    "Authentication failed: " + error.message
  );
});

/* =========================================
   RESTORE PREVIOUS ROOM
========================================= */

async function restoreSession() {
  try {
    const saved = JSON.parse(
      localStorage.getItem(SESSION_KEY)
    );

    if (
      !saved ||
      !/^[A-Z0-9]{3,12}$/.test(saved.code) ||
      !["player1", "player2"].includes(saved.role)
    ) {
      return;
    }

    const uid = auth.currentUser.uid;

    const snapshot = await get(
      ref(db, "rooms/" + saved.code)
    );

    if (!snapshot.exists()) {
      clearSession();
      return;
    }

    const room = snapshot.val();

    if (
      !room.players ||
      room.players[saved.role] !== uid
    ) {
      clearSession();
      return;
    }

    currentRoom = saved.code;
    currentRole = saved.role;

    showRoomStatus(
      "Reconnected to room " + saved.code
    );

    if (saved.role === "player1") {
      const panel = document.getElementById("createdRoomPanel");
      const codeDisplay = document.getElementById("displayRoomCode");

      if (panel) panel.classList.remove("hidden");
      if (codeDisplay) codeDisplay.textContent = saved.code;
    }

    listenToRoom(saved.code);

  } catch (error) {
    console.error("Session restoration error:", error);
    showRoomStatus("Could not restore your previous room.");
  }
}

/* =========================================
   ROOM LISTENER
========================================= */

function listenToRoom(code) {
  stopRoomListener();

  const roomRef = ref(db, "rooms/" + code);

  roomListener = onValue(
    roomRef,

    async snapshot => {
      if (!snapshot.exists()) {
        showRoomStatus("This room no longer exists.");
        clearSession();
        return;
      }

      const room = snapshot.val();

      // Start only when both players are present.
      if (
        room.status === "waiting" &&
        room.players &&
        room.players.player1 &&
        room.players.player2
      ) {
        try {
          await runTransaction(roomRef, current => {
            if (
              !current ||
              current.status !== "waiting" ||
              !current.players ||
              !current.players.player1 ||
              !current.players.player2
            ) {
              return;
            }

            current.status = "playing";
            current.currentWord = "FOOD";
            current.words = ["FOOD"];
            current.currentPlayer = 1;
            current.challenge = null;
            current.result = null;

            return current;
          });

        } catch (error) {
          showRoomStatus(
            "Game start error: " + error.message
          );
        }

        return;
      }

      if (room.status === "waiting") {
        showRoomStatus(
          "Room " + code + " is waiting for Player 2."
        );
      }

      if (room.status === "playing") {
        showRoomStatus("Both players are connected!");
      }

      if (room.status === "finished") {
        showRoomStatus("Game finished.");
      }

      if (typeof window.applyOnlineRoomState === "function") {
        window.applyOnlineRoomState(room, currentRole);
      }
    },

    error => {
      console.error("Room listener error:", error);

      showRoomStatus(
        "Room connection error: " + error.message
      );
    }
  );
}

/* =========================================
   CREATE ROOM
========================================= */

window.createRoom = async function() {
  try {
    const result = await authReady;
    const uid = result.user.uid;

    const input = document.getElementById("createRoomCode");

    const code = input.value.trim().toUpperCase();

    if (!/^[A-Z0-9]{3,12}$/.test(code)) {
      showRoomStatus(
        "Use 3–12 letters or numbers. Example: YABASA."
      );
      return false;
    }

    showRoomStatus("Creating room...");

    const roomRef = ref(db, "rooms/" + code);

    const transaction = await runTransaction(
      roomRef,
      room => {
        if (room !== null) return;

        return {
          roomCode: code,
          status: "waiting",
          currentWord: "FOOD",
          words: ["FOOD"],
          currentPlayer: 1,

          players: {
            player1: uid,
            player2: null
          },

          challenge: null,
          result: null,
          createdAt: Date.now()
        };
      }
    );

    if (!transaction.committed) {
      showRoomStatus(
        "Room code already exists. Choose another."
      );
      return false;
    }

    stopRoomListener();

    currentRoom = code;
    currentRole = "player1";

    saveSession(code, "player1");

    document.getElementById(
      "displayRoomCode"
    ).textContent = code;

    document.getElementById(
      "createdRoomPanel"
    ).classList.remove("hidden");

    showRoomStatus(
      "Room created! Share the code with your opponent."
    );

    listenToRoom(code);

    return true;

  } catch (error) {
    console.error("Create room error:", error);

    showRoomStatus(
      "Room creation failed: " + error.message
    );

    return false;
  }
};

/* =========================================
   JOIN ROOM - IMPROVED
========================================= */

window.joinRoom = async function() {
  try {
    const result = await authReady;
    const uid = result.user.uid;

    const input = document.getElementById("joinRoomCode");

    const code = input.value.trim().toUpperCase();

    if (!/^[A-Z0-9]{3,12}$/.test(code)) {
      showRoomStatus("Enter a valid room code.");
      return false;
    }

    showRoomStatus("Checking room " + code + "...");

    const roomRef = ref(db, "rooms/" + code);

    // First inspect the room to provide a useful reason.
    const snapshot = await get(roomRef);

    if (!snapshot.exists()) {
      showRoomStatus("Room " + code + " does not exist.");
      return false;
    }

    const existing = snapshot.val();

    if (existing.status !== "waiting") {
      showRoomStatus(
        "This room is not waiting for players."
      );
      return false;
    }

    if (
      !existing.players ||
      !existing.players.player1
    ) {
      showRoomStatus("The room host is missing.");
      return false;
    }

    if (existing.players.player1 === uid) {
      showRoomStatus(
        "This browser is already Player 1. Use your opponent's device to join."
      );
      return false;
    }

    if (
      existing.players.player2 &&
      existing.players.player2 !== uid
    ) {
      showRoomStatus(
        "This room already has Player 2."
      );
      return false;
    }

    // Reserve Player 2 atomically.
    const transaction = await runTransaction(
      roomRef,
      room => {
        if (!room || room.status !== "waiting") {
          return;
        }

        if (
          !room.players ||
          !room.players.player1
        ) {
          return;
        }

        if (room.players.player1 === uid) {
          return;
        }

        if (
          room.players.player2 &&
          room.players.player2 !== uid
        ) {
          return;
        }

        room.players.player2 = uid;

        return room;
      }
    );

    if (!transaction.committed) {
      // Inspect again to explain the rejection.
      const latest = await get(roomRef);

      if (!latest.exists()) {
        showRoomStatus("The room was removed.");
      } else {
        const latestRoom = latest.val();

        if (latestRoom.status !== "waiting") {
          showRoomStatus("The game has already started.");
        } else if (
          latestRoom.players &&
          latestRoom.players.player2
        ) {
          showRoomStatus("Player 2's place is occupied.");
        } else {
          showRoomStatus(
            "Could not reserve Player 2. Please try again."
          );
        }
      }

      return false;
    }

    stopRoomListener();

    currentRoom = code;
    currentRole = "player2";

    saveSession(code, "player2");

    showRoomStatus(
      "Successfully joined room " + code + "!"
    );

    listenToRoom(code);

    return true;

  } catch (error) {
    console.error("Join room error:", error);

    showRoomStatus(
      "JOIN ERROR: " + error.message
    );

    return false;
  }
};

/* =========================================
   ROOM UPDATE HELPER
========================================= */

async function changeRoom(changeFunction) {
  if (!currentRoom || !currentRole) {
    showRoomStatus("You are not connected to a room.");
    return false;
  }

  const roomRef = ref(db, "rooms/" + currentRoom);

  const playerNumber =
    currentRole === "player1" ? 1 : 2;

  const transaction = await runTransaction(
    roomRef,
    room => {
      if (!room || room.status !== "playing") {
        return;
      }

      const accepted = changeFunction(
        room,
        playerNumber
      );

      if (accepted === false) return;

      return room;
    }
  );

  return transaction.committed;
}

/* =========================================
   WORD VALIDATION
========================================= */

function oneLetterChanged(oldWord, newWord) {
  if (
    !oldWord ||
    !newWord ||
    oldWord.length !== newWord.length
  ) {
    return false;
  }

  let differences = 0;

  for (let i = 0; i < oldWord.length; i++) {
    if (oldWord[i] !== newWord[i]) {
      differences++;
    }
  }

  return differences === 1;
}

/* =========================================
   ONLINE WORD MOVE
========================================= */

window.sendOnlineMove = async function(newWord) {
  try {
    const accepted = await changeRoom(
      (room, playerNumber) => {
        if (room.currentPlayer !== playerNumber) return false;
        if (room.challenge) return false;
        if (!Array.isArray(room.words)) return false;
        if (room.words.includes(newWord)) return false;

        if (!oneLetterChanged(room.currentWord, newWord)) {
          return false;
        }

        room.currentWord = newWord;
        room.words.push(newWord);

        room.currentPlayer =
          playerNumber === 1 ? 2 : 1;

        room.lastAction =
          "Player " + playerNumber + " played " + newWord;
      }
    );

    if (!accepted) showRoomStatus("Move rejected.");

    return accepted;

  } catch (error) {
    showRoomStatus("Move error: " + error.message);
    return false;
  }
};

/* =========================================
   ONLINE CHALLENGE
========================================= */

window.sendOnlineChallenge = async function() {
  try {
    return await changeRoom(
      (room, playerNumber) => {
        if (room.currentPlayer !== playerNumber) return false;
        if (room.challenge) return false;

        room.challenge = {
          challenger: playerNumber,
          opponent: playerNumber === 1 ? 2 : 1
        };

        room.lastAction =
          "Player " + playerNumber + " declared stuck.";
      }
    );

  } catch (error) {
    showRoomStatus("Challenge error: " + error.message);
    return false;
  }
};

/* =========================================
   ONLINE PROOF
========================================= */

window.sendOnlineProof = async function(newWord) {
  try {
    return await changeRoom(
      (room, playerNumber) => {
        if (!room.challenge) return false;

        if (room.challenge.opponent !== playerNumber) {
          return false;
        }

        if (!oneLetterChanged(room.currentWord, newWord)) {
          return false;
        }

        if (room.words.includes(newWord)) return false;

        room.words.push(newWord);
        room.currentWord = newWord;
        room.status = "finished";

        room.result = {
          title: "PLAYER " + playerNumber + " WINS!",
          message:
            "Player " + playerNumber +
            " proved another valid word: " + newWord,
          winner: playerNumber,
          type: "win"
        };

        room.challenge = null;
      }
    );

  } catch (error) {
    showRoomStatus("Proof error: " + error.message);
    return false;
  }
};

/* =========================================
   ONLINE DRAW
========================================= */

window.sendOnlineCannotProve = async function() {
  try {
    return await changeRoom(
      (room, playerNumber) => {
        if (!room.challenge) return false;

        if (room.challenge.opponent !== playerNumber) {
          return false;
        }

        room.status = "finished";

        room.result = {
          title: "DRAW!",
          message:
            "The opponent could not demonstrate another valid word.",
          type: "draw"
        };

        room.challenge = null;
      }
    );

  } catch (error) {
    showRoomStatus("Result error: " + error.message);
    return false;
  }
};

/* =========================================
   LEAVE ROOM LISTENER
========================================= */

window.leaveOnlineRoom = function() {
  stopRoomListener();

  // Keep the Firebase room and saved session.
  // This allows the player to reconnect later.

  currentRoom = null;
  currentRole = null;
};

/* =========================================
   MODULE READY
========================================= */

console.log("WORD SWITCH Firebase Engine 2.0 loaded.");
