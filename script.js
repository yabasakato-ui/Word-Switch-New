
/* =========================================
   WORD SWITCH - MAIN GAME ENGINE
========================================= */

import "./firebase.js";

/* =========================================
   GAME STATE
========================================= */

const state = {
  mode: "offline",
  currentWord: "FOOD",
  words: ["FOOD"],
  currentPlayer: 1,
  challenger: null,
  challengeActive: false,
  checking: false,
  onlineRole: null,
  room: null,
  finished: false
};

const PROFILE_KEY = "wordSwitchProfile";
const STATS_KEY = "wordSwitchStats";

const $ = id => document.getElementById(id);

/* =========================================
   SCREEN MANAGEMENT
========================================= */

function showScreen(screenId) {
  document.querySelectorAll(".screen").forEach(screen => {
    screen.classList.add("hidden");
  });

  const screen = $(screenId);

  if (screen) {
    screen.classList.remove("hidden");
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function goHome() {
  if (state.mode === "online" &&
      typeof window.leaveOnlineRoom === "function") {
    window.leaveOnlineRoom();
  }

  state.room = null;
  state.onlineRole = null;
  state.challengeActive = false;
  state.challenger = null;
  state.finished = false;

  showScreen("homeScreen");
}

function showInstructions() {
  showScreen("instructionsScreen");
}

/* =========================================
   PROFILE
========================================= */

function loadProfile() {
  try {
    return JSON.parse(localStorage.getItem(PROFILE_KEY)) || {
      username: "Player"
    };
  } catch {
    return { username: "Player" };
  }
}

function saveProfile() {
  const username = $("usernameInput").value.trim();

  if (username.length < 2 || username.length > 20) {
    $("profileMessage").textContent =
      "Username must contain 2–20 characters.";
    return;
  }

  const profile = { username };

  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));

  $("profileMessage").textContent = "Profile saved successfully!";
}

function openProfile() {
  $("usernameInput").value = loadProfile().username;
  $("profileMessage").textContent = "";
  showScreen("profileScreen");
}

/* =========================================
   STATISTICS
========================================= */

function loadStats() {
  try {
    return JSON.parse(localStorage.getItem(STATS_KEY)) || {
      wins: 0,
      draws: 0,
      losses: 0,
      points: 0,
      matches: []
    };
  } catch {
    return {
      wins: 0,
      draws: 0,
      losses: 0,
      points: 0,
      matches: []
    };
  }
}

function recordResult(result, description) {
  const stats = loadStats();

  if (result === "win") {
    stats.wins++;
    stats.points += 3;
  } else if (result === "draw") {
    stats.draws++;
    stats.points += 2;
  } else if (result === "loss") {
    stats.losses++;
    stats.points += 1;
  }

  stats.matches.unshift({
    result,
    description,
    date: new Date().toLocaleDateString()
  });

  stats.matches = stats.matches.slice(0, 30);

  localStorage.setItem(STATS_KEY, JSON.stringify(stats));
}

/* =========================================
   LEADERBOARD SCREEN
========================================= */

function openLeaderboard() {
  const stats = loadStats();

  $("winsCount").textContent = stats.wins;
  $("drawsCount").textContent = stats.draws;
  $("lossesCount").textContent = stats.losses;
  $("totalPoints").textContent = stats.points;

  const history = $("matchHistory");
  history.innerHTML = "";

  if (stats.matches.length === 0) {
    history.innerHTML = "<li>No matches played yet.</li>";
  } else {
    stats.matches.forEach(match => {
      const item = document.createElement("li");
      item.textContent =
        match.description + " — " + match.date;
      history.appendChild(item);
    });
  }

  $("leaderboardList").innerHTML =
    "<li>Your local profile: " +
    loadProfile().username +
    " — " + stats.points + " points</li>";

  showScreen("leaderboardScreen");
}

/* =========================================
   START GAME
========================================= */

function resetGame() {
  state.currentWord = "FOOD";
  state.words = ["FOOD"];
  state.currentPlayer = 1;
  state.challenger = null;
  state.challengeActive = false;
  state.checking = false;
  state.finished = false;

  $("wordInput").value = "";
  $("proofWordInput").value = "";
  $("gameMessage").textContent = "";

  $("challengePanel").classList.add("hidden");
  $("resultPanel").classList.add("hidden");

  $("wordInput").disabled = false;
  $("submitWordButton").disabled = false;
  $("stuckButton").disabled = false;

  updateGame();
}

function startGame(mode) {
  state.mode = mode;

  if (mode === "online") {
    showScreen("lobbyScreen");
    $("roomMessage").textContent = "";
    $("createdRoomPanel").classList.add("hidden");
    return;
  }

  state.onlineRole = null;
  state.room = null;

  resetGame();

  $("gameModeTitle").textContent = "OFFLINE GAME";

  $("playerOneName").textContent =
    loadProfile().username;

  $("playerTwoName").textContent = "Player 2";

  showScreen("gameScreen");

  $("gameMessage").textContent =
    "Player 1 begins. Change one letter!";
}

/* =========================================
   WORD VALIDATION
========================================= */

function normalizeWord(word) {
  return word.trim().toUpperCase();
}

function validWordFormat(word) {
  return /^[A-Z]+$/.test(word);
}

function changesOneLetter(oldWord, newWord) {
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

async function isEnglishWord(word) {
  try {
    const response = await fetch(
      "https://api.dictionaryapi.dev/api/v2/entries/en/" +
      encodeURIComponent(word.toLowerCase())
    );

    return response.ok;
  } catch (error) {
    throw new Error(
      "Could not check the dictionary. Check your internet connection."
    );
  }
}

/* =========================================
   UPDATE GAME DISPLAY
========================================= */

function updateGame() {
  $("currentWord").textContent = state.currentWord;

  if (state.mode === "offline") {
    $("turnMessage").textContent =
      "Player " + state.currentPlayer + "'s turn";
  }

  const history = $("wordHistory");
  history.innerHTML = "";

  state.words.forEach(word => {
    const item = document.createElement("li");
    item.textContent = word;
    history.appendChild(item);
  });
}

/* =========================================
   SUBMIT WORD
========================================= */

async function submitWord() {
  if (state.checking || state.finished) return;

  if (state.mode === "online") {
    if (state.challengeActive) return;

    if (!state.room ||
        state.room.status !== "playing") {
      $("gameMessage").textContent =
        "The online game is not ready.";
      return;
    }

    const myPlayer =
      state.onlineRole === "player1" ? 1 : 2;

    if (state.currentPlayer !== myPlayer) {
      $("gameMessage").textContent =
        "Wait for your turn.";
      return;
    }
  }

  const newWord = normalizeWord($("wordInput").value);

  if (!validWordFormat(newWord)) {
    $("gameMessage").textContent =
      "Enter a word using English letters only.";
    return;
  }

  if (newWord.length !== state.currentWord.length) {
    $("gameMessage").textContent =
      "Your new word must have the same length.";
    return;
  }

  if (!changesOneLetter(state.currentWord, newWord)) {
    $("gameMessage").textContent =
      "You must change exactly one letter.";
    return;
  }

  if (state.words.includes(newWord)) {
    $("gameMessage").textContent =
      "That word has already been used.";
    return;
  }

  state.checking = true;
  $("submitWordButton").disabled = true;
  $("gameMessage").textContent =
    "Checking your word...";

  try {
    const valid = await isEnglishWord(newWord);

    if (!valid) {
      $("gameMessage").textContent =
        "That word was not found in the dictionary.";
      return;
    }

    if (state.mode === "online") {
      const accepted =
        await window.sendOnlineMove(newWord);

      if (!accepted) {
        $("gameMessage").textContent =
          "Move rejected. Please try again.";
      }

      $("wordInput").value = "";
      return;
    }

    state.currentWord = newWord;
    state.words.push(newWord);
    state.currentPlayer =
      state.currentPlayer === 1 ? 2 : 1;

    $("wordInput").value = "";

    updateGame();

    $("gameMessage").textContent =
      "Valid word! Your opponent's turn.";

  } catch (error) {
    $("gameMessage").textContent = error.message;
  } finally {
    state.checking = false;

    if (!state.finished &&
        !state.challengeActive &&
        state.mode === "offline") {
      $("submitWordButton").disabled = false;
    }

    if (state.mode === "online" &&
        !state.challengeActive) {
      $("submitWordButton").disabled = false;
    }
  }
}

/* =========================================
   DECLARE STUCK
========================================= */

async function declareStuck() {
  if (state.finished || state.challengeActive) return;

  if (state.mode === "online") {
    const myPlayer =
      state.onlineRole === "player1" ? 1 : 2;

    if (state.currentPlayer !== myPlayer) {
      $("gameMessage").textContent =
        "Only the player whose turn it is can declare stuck.";
      return;
    }

    const accepted =
      await window.sendOnlineChallenge();

    if (!accepted) {
      $("gameMessage").textContent =
        "Could not start the challenge.";
    }

    return;
  }

  state.challengeActive = true;
  state.challenger = state.currentPlayer;

  $("challengePanel").classList.remove("hidden");

  $("challengeMessage").textContent =
    "Player " +
    (state.challenger === 1 ? 2 : 1) +
    ", prove another valid word from " +
    state.currentWord + ".";

  $("wordInput").disabled = true;
  $("submitWordButton").disabled = true;
  $("stuckButton").disabled = true;

  $("gameMessage").textContent =
    "Challenge started!";
}

/* =========================================
   PROVE ANOTHER WORD
========================================= */

async function proveWord() {
  if (!state.challengeActive ||
      state.checking ||
      state.finished) return;

  const newWord =
    normalizeWord($("proofWordInput").value);

  if (!validWordFormat(newWord)) {
    $("challengeMessage").textContent =
      "Enter a valid word using English letters.";
    return;
  }

  if (newWord.length !== state.currentWord.length) {
    $("challengeMessage").textContent =
      "The word must have the same length.";
    return;
  }

  if (!changesOneLetter(state.currentWord, newWord)) {
    $("challengeMessage").textContent =
      "Change exactly one letter.";
    return;
  }

  if (state.words.includes(newWord)) {
    $("challengeMessage").textContent =
      "That word has already been used.";
    return;
  }

  state.checking = true;
  $("proveWordButton").disabled = true;

  $("challengeMessage").textContent =
    "Checking your proof...";

  try {
    const valid = await isEnglishWord(newWord);

    if (!valid) {
      $("challengeMessage").textContent =
        "That word was not found in the dictionary.";
      return;
    }

    if (state.mode === "online") {
      const accepted =
        await window.sendOnlineProof(newWord);

      if (!accepted) {
        $("challengeMessage").textContent =
          "The proof was rejected.";
      }

      return;
    }

    const winner =
      state.challenger === 1 ? 2 : 1;

    state.currentWord = newWord;
    state.words.push(newWord);

    finishGame(
      "PLAYER " + winner + " WINS!",
      "Player " + winner +
      " proved another valid word: " + newWord,
      winner
    );

  } catch (error) {
    $("challengeMessage").textContent =
      error.message;
  } finally {
    state.checking = false;
    $("proveWordButton").disabled = false;
  }
}

/* =========================================
   CANNOT PROVE
========================================= */

async function cannotProve() {
  if (!state.challengeActive || state.finished) return;

  if (state.mode === "online") {
    const accepted =
      await window.sendOnlineCannotProve();

    if (!accepted) {
      $("challengeMessage").textContent =
        "Could not complete this action.";
    }

    return;
  }

  finishGame(
    "DRAW!",
    "The opponent could not demonstrate another valid word.",
    0
  );
}

/* =========================================
   FINISH GAME
========================================= */

function finishGame(title, message, winner) {
  state.finished = true;

  $("resultTitle").textContent = title;
  $("resultMessage").textContent = message;

  $("resultPanel").classList.remove("hidden");
  $("challengePanel").classList.add("hidden");

  $("wordInput").disabled = true;
  $("submitWordButton").disabled = true;
  $("stuckButton").disabled = true;

  if (state.mode === "offline") {
    if (winner === 0) {
      recordResult("draw", "Draw");
    } else if (winner === 1) {
      recordResult("win", "Player 1 won");
    } else {
      recordResult("loss", "Player 2 won");
    }
  }

  $("gameMessage").textContent = "Game finished.";
}

/* =========================================
   RECEIVE ONLINE GAME UPDATES
========================================= */

window.applyOnlineRoomState = function(room, role) {
  state.room = room;
  state.onlineRole = role;
  state.mode = "online";

  if (!room) return;

  if (room.status === "waiting") {
    showScreen("lobbyScreen");
    return;
  }

  showScreen("gameScreen");

  state.currentWord = room.currentWord || "FOOD";
  state.words = room.words || ["FOOD"];
  state.currentPlayer = room.currentPlayer || 1;

  $("gameModeTitle").textContent = "ONLINE GAME";

  $("playerOneName").textContent = "Player 1";
  $("playerTwoName").textContent = "Player 2";

  updateGame();

  const myPlayer = role === "player1" ? 1 : 2;

  if (room.status === "finished") {
    state.finished = true;

    $("resultTitle").textContent =
      room.result?.title || "GAME FINISHED";

    $("resultMessage").textContent =
      room.result?.message || "";

    $("resultPanel").classList.remove("hidden");
    $("challengePanel").classList.add("hidden");

    $("wordInput").disabled = true;
    $("submitWordButton").disabled = true;
    $("stuckButton").disabled = true;

    return;
  }

  state.finished = false;

  $("resultPanel").classList.add("hidden");

  const isMyTurn = state.currentPlayer === myPlayer;

  $("turnMessage").textContent = isMyTurn
    ? "YOUR TURN"
    : "OPPONENT'S TURN";

  state.challengeActive = !!room.challenge;

  if (room.challenge) {
    $("challengePanel").classList.remove("hidden");

    const opponent = room.challenge.opponent;

    $("challengeMessage").textContent =
      opponent === myPlayer
        ? "You must prove another valid word!"
        : "Your opponent must prove another word.";

    const canProve = opponent === myPlayer;

    $("proofWordInput").disabled = !canProve;
    $("proveWordButton").disabled = !canProve;
    $("cannotProveButton").disabled = !canProve;

  } else {
    $("challengePanel").classList.add("hidden");
  }

  $("wordInput").disabled =
    !isMyTurn || state.challengeActive;

  $("submitWordButton").disabled =
    !isMyTurn || state.challengeActive;

  $("stuckButton").disabled =
    !isMyTurn || state.challengeActive;

  $("gameMessage").textContent =
    isMyTurn ? "Make your move." : "Waiting for opponent.";
};

/* =========================================
   REACTIONS
========================================= */

function sendReaction(emoji) {
  $("reactionMessage").textContent =
    "You reacted: " + emoji;
}

/* =========================================
   BUTTON EVENTS
========================================= */

$("offlineButton").addEventListener("click", () => {
  startGame("offline");
});

$("onlineButton").addEventListener("click", () => {
  startGame("online");
});

$("profileButton").addEventListener("click", openProfile);

$("leaderboardButton").addEventListener(
  "click",
  openLeaderboard
);

$("instructionsButton").addEventListener(
  "click",
  showInstructions
);

$("saveProfileButton").addEventListener(
  "click",
  saveProfile
);

$("createRoomButton").addEventListener("click", async () => {
  $("roomMessage").textContent = "Creating room...";
  $("createdRoomPanel").classList.add("hidden");

  try {
    await window.createRoom();
  } catch (error) {
    $("roomMessage").textContent = error.message;
  }
});

$("joinRoomButton").addEventListener("click", async () => {
  $("roomMessage").textContent = "Joining room...";

  try {
    await window.joinRoom();
  } catch (error) {
    $("roomMessage").textContent = error.message;
  }
});

$("submitWordButton").addEventListener("click", submitWord);

$("stuckButton").addEventListener("click", declareStuck);

$("proveWordButton").addEventListener("click", proveWord);

$("cannotProveButton").addEventListener(
  "click",
  cannotProve
);

$("returnHomeButton").addEventListener("click", goHome);

$("leaveGameButton").addEventListener("click", goHome);

document.querySelectorAll(".backButton").forEach(button => {
  button.addEventListener("click", goHome);
});

document.querySelectorAll(".reactionButton").forEach(button => {
  button.addEventListener("click", () => {
    sendReaction(button.dataset.emoji);
  });
});

$("copyRoomCodeButton").addEventListener("click", async () => {
  const code = $("displayRoomCode").textContent;

  try {
    await navigator.clipboard.writeText(code);
    $("waitingMessage").textContent =
      "Room code copied: " + code;
  } catch {
    $("waitingMessage").textContent =
      "Your room code is: " + code;
  }
});

/* =========================================
   KEYBOARD SUPPORT
========================================= */

$("wordInput").addEventListener("keydown", event => {
  if (event.key === "Enter") submitWord();
});

$("proofWordInput").addEventListener("keydown", event => {
  if (event.key === "Enter") proveWord();
});

/* =========================================
   ROOM CODE INPUT
========================================= */

$("createRoomCode").addEventListener("input", event => {
  event.target.value = event.target.value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
});

$("joinRoomCode").addEventListener("input", event => {
  event.target.value = event.target.value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
});

/* =========================================
   INITIALIZE APPLICATION
========================================= */

$("connectionStatus").textContent =
  "Checking connection...";

$("usernameInput").value =
  loadProfile().username;

console.log("WORD SWITCH game engine initialized.");
