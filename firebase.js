
/* =========================================
   WORD SWITCH - FIREBASE ENGINE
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
   SESSION STATE
========================================= */

let currentRoom = null;
let currentRole = null;
let roomListener = null;

const SESSION_KEY = "wordSwitchRoomSession";

function setConnectionStatus(message) {
  const element = document.getElementById("connectionStatus");

  if (element) {
    element.textContent = message;
  }
}

function showRoomStatus(message) {
  const element = document.getElementById("roomMessage");

  if (element) {
    element.textContent = message;
  }
}

function saveSession(code, role) {
  try {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ code, role })
    );
  } catch (error) {
    console.warn("Session could not be saved:", error);
  }
}

function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch (error) {
    console.warn("Session could not be cleared:", error);
  }
}

/* =========================================
   AUTHENTICATION
========================================= */

const authReady = signInAnonymously(auth);

authReady.then(() => {
  setConnectionStatus("Firebase connected");

  restoreSession();
}).catch(error => {
  console.error("Firebase authentication error:", error);

  setConnectionStatus("Firebase connection failed");

  showRoomStatus(
    "Authentication error: " + error.message
  );
});

/* =========================================
   ROOM SESSION RESTORATION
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

    if (!room.players ||
        room.players[saved.role] !== uid) {
      clearSession();
      return;
    }

    currentRoom = saved.code;
    currentRole = saved.role;

    showRoomStatus(
      "Restored room " + saved.code
    );

    listenToRoom(saved.code);

  } catch (error) {
    console.error("Room restoration error:", error);
  }
}

/* =========================================
   ROOM LISTENER
========================================= */

function listenToRoom(code) {
  if (roomListener) {
    roomListener();
    roomListener = null;
  }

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

      // Start the game once both players have joined.
      if (
        room.status === "waiting" &&
        room.players &&
        room.players.player1 &&
        room.players.player2
      ) {
        try {
          await runTransaction(roomRef, current => {
            if (
              current &&
              current.status === "waiting" &&
              current.players &&
              current.players.player1 &&
              current.players.player2
            ) {
              current.status = "playing";
              current.currentWord = "FOOD";
              current.words = ["FOOD"];
              current.currentPlayer = 1;
              current.challenge = null;
              current.result = null;
            }

            return current;
          });
        } catch (error) {
          showRoomStatus(
            "Could not start game: " + error.message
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

      if (
        typeof window.applyOnlineRoomState === "function"
      ) {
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
   CREATE CUSTOM ROOM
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

    showRoomStatus("Checking room code...");

    const roomRef = ref(db, "rooms/" + code);

    const resultTransaction = await runTransaction(
      roomRef,
      room => {
        if (room !== null) {
          return;
        }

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

    if (!resultTransaction.committed) {
      showRoomStatus(
        "This code is already taken. Choose another."
      );
      return false;
    }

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
      "Room created successfully!"
    );

    listenToRoom(code);

    return true;

  } catch (error) {
    console.error("Room creation error:", error);

    showRoomStatus(
      "Could not create room: " + error.message
    );

    return false;
  }
};

/* =========================================
   JOIN ROOM
========================================= */

window.joinRoom = async function() {
  try {
    const result = await authReady;
    const uid = result.user.uid;

    const code = document.getElementById(
      "joinRoomCode"
    ).value.trim().toUpperCase();

    if (!/^[A-Z0-9]{3,12}$/.test(code)) {
      showRoomStatus("Enter a valid room code.");
      return false;
    }

    const roomRef = ref(db, "rooms/" + code);

    showRoomStatus("Searching for room...");

    const transaction = await runTransaction(
      roomRef,
      room => {
        if (!room || room.status !== "waiting") {
          return;
        }

        if (!room.players || !room.players.player1) {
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
      showRoomStatus(
        "Room unavailable, full, or already started."
      );
      return false;
    }

    currentRoom = code;
    currentRole = "player2";

    saveSession(code, "player2");

    showRoomStatus("Joined room " + code + "!");

    listenToRoom(code);

    return true;

  } catch (error) {
    console.error("Room joining error:", error);

    showRoomStatus(
      "Could not join room: " + error.message
    );

    return false;
  }
};

/* =========================================
   CHANGE ROOM SAFELY
========================================= */

async function changeRoom(changeFunction) {
  if (!currentRoom || !currentRole) {
    showRoomStatus("You are not in a room.");
    return false;
  }

  const roomRef = ref(db, "rooms/" + currentRoom);

  const playerNumber =
    currentRole === "player1" ? 1 : 2;

  const result = await runTransaction(
    roomRef,
    room => {
      if (!room || room.status !== "playing") {
        return;
      }

      const changed = changeFunction(
        room,
        playerNumber
      );

      if (changed === false) {
        return;
      }

      return room;
    }
  );

  return result.committed;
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

        if (!Array.isArray(room.words)) {
          return false;
        }

        if (room.words.includes(newWord)) return false;

        if (
          !oneLetterChanged(
            room.currentWord,
            newWord
          )
        ) {
          return false;
        }

        room.currentWord = newWord;
        room.words.push(newWord);

        room.currentPlayer =
          playerNumber === 1 ? 2 : 1;

        room.lastAction =
          "Player " + playerNumber +
          " played " + newWord;
      }
    );

    if (!accepted) {
      showRoomStatus("Move rejected.");
    }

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
    const accepted = await changeRoom(
      (room, playerNumber) => {
        if (room.currentPlayer !== playerNumber) {
          return false;
        }

        if (room.challenge) return false;

        room.challenge = {
          challenger: playerNumber,
          opponent: playerNumber === 1 ? 2 : 1
        };

        room.lastAction =
          "Player " + playerNumber +
          " declared stuck.";
      }
    );

    return accepted;

  } catch (error) {
    showRoomStatus(
      "Challenge error: " + error.message
    );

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

        if (
          room.challenge.opponent !== playerNumber
        ) {
          return false;
        }

        if (room.words.includes(newWord)) return false;

        if (
          !oneLetterChanged(
            room.currentWord,
            newWord
          )
        ) {
          return false;
        }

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

        if (
          room.challenge.opponent !== playerNumber
        ) {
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
   LEAVE SCREEN
========================================= */

window.leaveOnlineRoom = function() {
  if (roomListener) {
    roomListener();
    roomListener = null;
  }

  // The Firebase room is NOT deleted.
  // The saved session is retained for restoration.

  currentRoom = null;
  currentRole = null;
};

/* =========================================
   VALIDATION HELPER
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

console.log("WORD SWITCH Firebase module loaded.");
