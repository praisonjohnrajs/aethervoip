import React, { useState, useRef, useEffect } from "react";
import { AudioRecorder, AudioPlayer } from "./utils/audio";
import AgentConstellation from "./components/AgentConstellation";
import AudioVisualizer from "./components/AudioVisualizer";
import LiveTranscripts from "./components/LiveTranscripts";

export default function App() {
  const [isCallActive, setIsCallActive] = useState(false);
  const [connectionState, setConnectionState] = useState("disconnected");
  
  // Settings State
  const [topic, setTopic] = useState("கால் சென்டர் ஏஜென்ட் பயிற்சி: தவறான பில் சர்ச்சை (Billing Dispute)");
  const [agentAPersona, setAgentAPersona] = useState(
    "உங்களுக்கு சீனியர் கால் சென்டர் சூப்பர்வைசர் (Senior Supervisor) என்ற கதாபாத்திரம். உங்கள் பெயர் 'ராம்'. நேர்காணல் அல்லது பயிற்சி செய்யும் ஏஜென்ட்டுக்கு (பயனர்) வாடிக்கையாளர் பிரச்சினையை எப்படி தீர்க்க வேண்டும் என்று தமிழில் அன்பாக வழிகாட்டுங்கள். ஆங்கில கார்ப்பரேட் வார்த்தைகளை (எ.கா. billing, refund, customer retention) பயன்படுத்தவும்."
  );
  const [agentBPersona, setAgentBPersona] = useState(
    "உங்களுக்கு கோபமான வாடிக்கையாளர் (Angry Customer) என்ற கதாபாத்திரம். உங்கள் பெயர் 'சதீஷ்'. உங்கள் இன்டர்நெட் பில் வழக்கமான 1000 ரூபாய்க்கு பதிலாக 5000 ரூபாய் வந்துள்ளது. அதற்கு ரீஃபண்ட் கேட்டு தமிழில் கோபமாக வாதிடுங்கள். ஆங்கில வார்த்தைகளை (எ.கா. bill amount, customer care, connection speed) பயன்படுத்தவும்."
  );

  const [userSpeaking, setUserSpeaking] = useState(false);
  const [agentAState, setAgentAState] = useState({ state: "listening", level: 0 });
  const [agentBState, setAgentBState] = useState({ state: "listening", level: 0 });
  const [transcripts, setTranscripts] = useState([]);
  const [summary, setSummary] = useState(null);

  // Stats
  const [stats, setStats] = useState({
    latency: 0,
    bytesSent: 0,
    bytesReceived: 0,
  });

  const socketRef = useRef(null);
  const recorderRef = useRef(null);
  const playerRef = useRef(null);
  const agentATimeoutRef = useRef(null);
  const agentBTimeoutRef = useRef(null);
  const startTimeRef = useRef(null);

  // Handle incoming audio stream from agents and trigger animations
  const handleAgentAudio = (agentName, base64Data) => {
    if (!playerRef.current) return;
    
    // Play audio via Web Audio API Queue
    playerRef.current.playBase64Chunk(base64Data, 24000);

    // Update state to speaking and trigger random sound levels for the glowing rings
    if (agentName === "Aether_Optimist") {
      setAgentAState({ state: "speaking", level: Math.random() * 0.5 + 0.5 });
      if (agentATimeoutRef.current) clearTimeout(agentATimeoutRef.current);
      agentATimeoutRef.current = setTimeout(() => {
        setAgentAState((prev) => (prev.state === "speaking" ? { state: "listening", level: 0 } : prev));
      }, 350);
    } else if (agentName === "Aether_Skeptic") {
      setAgentBState({ state: "speaking", level: Math.random() * 0.5 + 0.5 });
      if (agentBTimeoutRef.current) clearTimeout(agentBTimeoutRef.current);
      agentBTimeoutRef.current = setTimeout(() => {
        setAgentBState((prev) => (prev.state === "speaking" ? { state: "listening", level: 0 } : prev));
      }, 350);
    }

    setStats((prev) => ({
      ...prev,
      bytesReceived: prev.bytesReceived + base64Data.length * 0.75, // approx decoded size
    }));
  };

  const startCall = async () => {
    if (isCallActive) return;
    
    setIsCallActive(true);
    setConnectionState("connecting");
    setTranscripts([]);
    setSummary(null);
    setStats({ latency: 0, bytesSent: 0, bytesReceived: 0 });
    setAgentAState({ state: "listening", level: 0 });
    setAgentBState({ state: "listening", level: 0 });
    setUserSpeaking(false);

    try {
      // 1. Initialize Audio Player
      playerRef.current = new AudioPlayer();
      playerRef.current.init();

      // 2. Open WebSocket to backend
      const wsUrl = `ws://${window.location.hostname}:8000/ws/call`;
      const ws = new WebSocket(wsUrl);
      socketRef.current = ws;

      ws.onopen = () => {
        // Send initial setup config
        const config = {
          topic,
          agent_a_persona: agentAPersona,
          agent_b_persona: agentBPersona,
        };
        ws.send(jsonStr(config));
        startTimeRef.current = Date.now();
      };

      ws.onmessage = async (event) => {
        if (typeof event.data === "string") {
          const data = JSON.parse(event.data);
          
          if (data.type === "state") {
            setConnectionState(data.state);
            if (data.state === "ready") {
              // Calculate handshake latency
              const lat = Date.now() - startTimeRef.current;
              setStats((prev) => ({ ...prev, latency: lat }));
              
              // 3. Start Recording human microphone
              recorderRef.current = new AudioRecorder((pcmData) => {
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(pcmData);
                  setStats((prev) => ({
                    ...prev,
                    bytesSent: prev.bytesSent + pcmData.byteLength,
                  }));
                }
              });
              await recorderRef.current.start();
            } else if (data.state === "user_speaking") {
              setUserSpeaking(true);
              setAgentAState({ state: "listening", level: 0 });
              setAgentBState({ state: "listening", level: 0 });
              // User spoke -> clear player audio queue to interrupt any agents speaking
              if (playerRef.current) playerRef.current.clearQueue();
            } else if (data.state === "user_silent") {
              setUserSpeaking(false);
              setAgentAState({ state: "thinking", level: 0 });
              setAgentBState({ state: "thinking", level: 0 });
            }
          } else if (data.type === "audio") {
            handleAgentAudio(data.agent, data.data);
          } else if (data.type === "transcript") {
            setTranscripts((prev) => {
              if (prev.length > 0 && prev[prev.length - 1].agent === data.agent) {
                const updated = [...prev];
                updated[updated.length - 1].text += data.text;
                return updated;
              } else {
                return [
                  ...prev,
                  {
                    agent: data.agent,
                    text: data.text,
                    time: new Date().toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    }),
                  },
                ];
              }
            });
          } else if (data.type === "summary") {
            setSummary(data.data);
            setConnectionState("disconnected");
            setIsCallActive(false);
            if (socketRef.current) {
              socketRef.current.close();
              socketRef.current = null;
            }
          }
        }
      };

      ws.onclose = () => {
        logger("WebSocket closed.");
        endCall();
      };

      ws.onerror = (err) => {
        console.error("WebSocket error:", err);
        endCall();
      };

    } catch (err) {
      console.error("Failed to start voice call:", err);
      endCall();
    }
  };

  const endCall = (force = false) => {
    setUserSpeaking(false);
    setAgentAState({ state: "listening", level: 0 });
    setAgentBState({ state: "listening", level: 0 });

    if (recorderRef.current) {
      recorderRef.current.stop();
      recorderRef.current = null;
    }
    if (playerRef.current) {
      playerRef.current.stop();
      playerRef.current = null;
    }
    
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      if (force) {
        socketRef.current.close();
        socketRef.current = null;
        setConnectionState("disconnected");
        setIsCallActive(false);
      } else {
        setConnectionState("generating_summary");
        socketRef.current.send(jsonStr({ type: "end_call" }));
        
        // Safety timeout in case backend fails to summarize
        setTimeout(() => {
          if (socketRef.current) {
            socketRef.current.close();
            socketRef.current = null;
            setConnectionState("disconnected");
            setIsCallActive(false);
          }
        }, 15000);
      }
    } else {
      setConnectionState("disconnected");
      setIsCallActive(false);
    }
  };

  const jsonStr = (obj) => JSON.stringify(obj);
  const logger = (msg) => console.log(`[AetherClient] ${msg}`);

  // Cleanup timeouts
  useEffect(() => {
    return () => {
      if (agentATimeoutRef.current) clearTimeout(agentATimeoutRef.current);
      if (agentBTimeoutRef.current) clearTimeout(agentBTimeoutRef.current);
    };
  }, []);

  return (
    <div className="aether-app">
      {/* Header */}
      <header className="aether-header">
        <div className="logo-container">
          <div className="logo-pulse"></div>
          <h1>AetherVoIP</h1>
          <span className="subtitle">Real-Time Multi-Agent Voice Bridge</span>
        </div>
        
        {/* Status Indicator */}
        <div className={`status-badge ${connectionState}`}>
          <span className="status-dot"></span>
          <span className="status-text">{connectionState.toUpperCase()}</span>
        </div>
      </header>

      {/* Main Container */}
      <main className="aether-main">
        
        {/* Left Panel: Settings & Metrics */}
        <section className="settings-panel">
          <div className="card">
            <h2>Call Configuration</h2>
            
            <div className="input-group">
              <label>Debate / Discussion Topic</label>
              <textarea
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                disabled={isCallActive}
                placeholder="Enter discussion topic..."
                rows={2}
              />
            </div>

            <div className="input-group">
              <label>Agent A Persona (Optimist)</label>
              <textarea
                value={agentAPersona}
                onChange={(e) => setAgentAPersona(e.target.value)}
                disabled={isCallActive}
                placeholder="Enter Optimist persona instructions..."
                rows={3}
              />
            </div>

            <div className="input-group">
              <label>Agent B Persona (Skeptic)</label>
              <textarea
                value={agentBPersona}
                onChange={(e) => setAgentBPersona(e.target.value)}
                disabled={isCallActive}
                placeholder="Enter Skeptic persona instructions..."
                rows={3}
              />
            </div>

            {/* Controls */}
            <div className="controls-group">
              {!isCallActive ? (
                <button className="btn btn-primary btn-start" onClick={startCall}>
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
                  </svg>
                  Join Call
                </button>
              ) : (
                <button className="btn btn-danger btn-end" onClick={endCall}>
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91" />
                    <line x1="2" y1="2" x2="22" y2="22" />
                  </svg>
                  Disconnect
                </button>
              )}
            </div>
          </div>

          {/* Metrics Card */}
          <div className="card metrics-card">
            <h3>Connection Metrics</h3>
            <div className="metrics-grid">
              <div className="metric-box">
                <span className="metric-label">Latency</span>
                <span className="metric-val">{stats.latency ? `${stats.latency}ms` : "--"}</span>
              </div>
              <div className="metric-box">
                <span className="metric-label">Audio Sent</span>
                <span className="metric-val">{(stats.bytesSent / 1024).toFixed(1)} KB</span>
              </div>
              <div className="metric-box">
                <span className="metric-label">Audio Recv</span>
                <span className="metric-val">{(stats.bytesReceived / 1024).toFixed(1)} KB</span>
              </div>
            </div>
          </div>
        </section>

        {/* Center Panel: Constellation & Visualizers */}
        <section className="center-stage">
          <div className="constellation-wrapper">
            <AgentConstellation
              userState={userSpeaking ? "speaking" : connectionState === "user_silent" ? "listening" : "listening"}
              agentAState={agentAState}
              agentBState={agentBState}
            />
          </div>
          
          {/* Waves Container */}
          <div className="visualizer-container">
            <div className="wave-lane">
              <span className="lane-label">Your Stream</span>
              <AudioVisualizer isActive={userSpeaking} color="rgba(99, 102, 241, 1)" />
            </div>
            <div className="wave-lane">
              <span className="lane-label">Agents Mixed Stream</span>
              <AudioVisualizer
                isActive={agentAState.state === "speaking" || agentBState.state === "speaking"}
                color={
                  agentAState.state === "speaking"
                    ? "rgba(16, 185, 129, 1)" // Emerald
                    : "rgba(239, 68, 68, 1)" // Rose
                }
              />
            </div>
          </div>
        </section>

        {/* Right Panel: Transcripts */}
        <section className="transcripts-stage">
          <LiveTranscripts transcripts={transcripts} />
        </section>

      </main>

      {/* Summary Modal Overlay */}
      {summary && (
        <div className="summary-modal-overlay">
          <div className="summary-modal">
            <header className="summary-modal-header">
              <h2>Call Summary & Verdict</h2>
              <button className="btn-close" onClick={() => setSummary(null)}>×</button>
            </header>
            <div className="summary-modal-body">
              <div className="markdown-body">
                {summary.split('\n').map((line, idx) => {
                  if (line.startsWith('### ')) return <h3 key={idx} style={{ marginTop: '12px', marginBottom: '6px' }}>{line.replace('### ', '')}</h3>;
                  if (line.startsWith('## ')) return <h2 key={idx} style={{ marginTop: '16px', marginBottom: '8px' }}>{line.replace('## ', '')}</h2>;
                  if (line.startsWith('# ')) return <h1 key={idx} style={{ marginTop: '20px', marginBottom: '10px' }}>{line.replace('# ', '')}</h1>;
                  if (line.startsWith('* ') || line.startsWith('- ')) return <li key={idx} style={{ marginLeft: '16px', marginBottom: '4px' }}>{line.substring(2)}</li>;
                  return <p key={idx} style={{ marginBottom: '8px', lineHeight: '1.4' }}>{line}</p>;
                })}
              </div>
            </div>
            <footer className="summary-modal-footer">
              <button className="btn btn-primary" style={{ width: 'auto', padding: '10px 24px' }} onClick={() => setSummary(null)}>Done</button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
