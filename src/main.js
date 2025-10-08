import { initializeApp } from "firebase/app";
import { getFirestore, collection, doc, addDoc, getDoc, updateDoc, onSnapshot, setDoc } from "firebase/firestore";

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyCwkOruMF-9cFwwqyykpsjdiSKFNqwr2Nw",
  authDomain: "virtuesig-ed2ee.firebaseapp.com",
  projectId: "virtuesig-ed2ee",
  storageBucket: "virtuesig-ed2ee.firebasestorage.app",
  messagingSenderId: "95827912725",
  appId: "1:95827912725:web:8232bf9b00a256cc60861c",
  measurementId: "G-C7QH136WPS"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

// Global State
const servers = {
  iceServers: [
    {
      urls: ['stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'],
    },
  ],
  iceCandidatePoolSize: 10,
};

const pc = new RTCPeerConnection(servers);
let localStream = null;
let remoteStream = null;

// HTML elements
const webcamButton = document.getElementById('webcamButton');
const webcamVideo = document.getElementById('webcamVideo');
const callButton = document.getElementById('callButton');
const callInput = document.getElementById('callInput');
const answerButton = document.getElementById('answerButton');
const remoteVideo = document.getElementById('remoteVideo');
const hangupButton = document.getElementById('hangupButton');
const connectionStatus = document.getElementById('connectionStatus');

pc.onconnectionstatechange = (event) => {
  if (pc.connectionState === 'connected') {
    connectionStatus.innerText = 'Connected! 🟢';
  }
};

// 1. Setup media sources
webcamButton.onclick = async () => {
  localStream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
  remoteStream = new MediaStream();

  localStream.getTracks().forEach((track) => {
    pc.addTrack(track, localStream);
  });

  pc.ontrack = (event) => {
    event.streams[0].getTracks().forEach((track) => {
      remoteStream.addTrack(track);
    });
  };

  webcamVideo.srcObject = localStream;
  remoteVideo.srcObject = remoteStream;

  callButton.disabled = false;
  answerButton.disabled = false;
  webcamButton.disabled = true;
};

// 2. Create an offer
callButton.onclick = async () => {
  const callDocRef = doc(collection(db, 'calls'));
  const offerCandidates = collection(callDocRef, 'offerCandidates');
  const answerCandidates = collection(callDocRef, 'answerCandidates');
  callInput.value = callDocRef.id;

  pc.onicecandidate = (event) => {
    event.candidate && addDoc(offerCandidates, event.candidate.toJSON());
  };

  const offerDescription = await pc.createOffer();
  await pc.setLocalDescription(offerDescription);
  const offer = { sdp: offerDescription.sdp, type: offerDescription.type };
  await setDoc(callDocRef, { offer });

  onSnapshot(callDocRef, (snapshot) => {
    const data = snapshot.data();
    if (!pc.currentRemoteDescription && data?.answer) {
      const answerDescription = new RTCSessionDescription(data.answer);
      pc.setRemoteDescription(answerDescription);
    }
  });

  onSnapshot(answerCandidates, (snapshot) => {
    snapshot.docChanges().forEach((change) => {
      if (change.type === 'added') {
        pc.addIceCandidate(new RTCIceCandidate(change.doc.data()));
      }
    });
  });

  hangupButton.disabled = false;
};

// 3. Answer the call
answerButton.onclick = async () => {
  const callId = callInput.value;
  const callDocRef = doc(db, 'calls', callId);
  const answerCandidates = collection(callDocRef, 'answerCandidates');
  const offerCandidates = collection(callDocRef, 'offerCandidates');

  pc.onicecandidate = (event) => {
    event.candidate && addDoc(answerCandidates, event.candidate.toJSON());
  };

  const callData = (await getDoc(callDocRef)).data();
  const offerDescription = callData.offer;
  await pc.setRemoteDescription(new RTCSessionDescription(offerDescription));

  const answerDescription = await pc.createAnswer();
  await pc.setLocalDescription(answerDescription);
  const answer = { type: answerDescription.type, sdp: answerDescription.sdp };
  await updateDoc(callDocRef, { answer });
  
  // THIS LINE IS NEW: Enable hangup for the listener
  hangupButton.disabled = false;

  onSnapshot(offerCandidates, (snapshot) => {
    snapshot.docChanges().forEach((change) => {
      if (change.type === 'added') {
        pc.addIceCandidate(new RTCIceCandidate(change.doc.data()));
      }
    });
  });
};

// 4. Hangup
// THIS ENTIRE FUNCTION IS NEW
hangupButton.onclick = async () => {
  // Stop all tracks
  localStream.getTracks().forEach(track => track.stop());
  
  // Close the connection
  pc.close();
  
  // Reset UI
  webcamButton.disabled = false;
  callButton.disabled = true;
  answerButton.disabled = true;
  hangupButton.disabled = true;
  connectionStatus.innerText = '';
  callInput.value = '';
  
  // Optional: You could also delete the call document from Firestore here
};