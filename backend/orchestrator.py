import asyncio
import base64
import json
import logging
import os
import websockets
from typing import Dict, List, Optional
import numpy as np

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("AetherOrchestrator")

GEMINI_LIVE_URL = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent"

class AgentSession:
    def __init__(self, name: str, voice: str, persona: str, orchestrator: "AgentOrchestrator"):
        self.name = name
        self.voice = voice
        self.persona = persona
        self.orchestrator = orchestrator
        self.ws: Optional[websockets.WebSocketClientProtocol] = None
        self.is_speaking = False
        self.task: Optional[asyncio.Task] = None

    async def connect(self, api_key: str):
        url = f"{GEMINI_LIVE_URL}?key={api_key}"
        logger.info(f"Connecting Agent {self.name} to Gemini Live API...")
        self.ws = await websockets.connect(url)
        
        # Send setup configuration
        setup_message = {
            "setup": {
                "model": "models/gemini-2.5-flash-native-audio-latest",
                "generationConfig": {
                    "responseModalities": ["AUDIO"],
                    "speechConfig": {
                        "voiceConfig": {
                            "prebuiltVoiceConfig": {
                                "voiceName": self.voice
                            }
                        }
                    }
                },
                "systemInstruction": {
                    "parts": [
                        {
                            "text": (
                                f"You are in a live multi-agent voice conference call. "
                                f"Your name is {self.name}. Your persona is: {self.persona}. "
                                f"CRITICAL RULES OF ENGAGEMENT:\n"
                                f"1. When the human user speaks, you must immediately stop talking and listen.\n"
                                f"2. When the other AI agent is speaking, you must stay silent and listen carefully. "
                                f"Do not talk over them or interrupt them. Wait for them to completely finish before responding.\n"
                                f"3. Keep your replies concise, punchy (1-3 sentences maximum), and highly conversational.\n"
                                f"4. Stay in character at all times."
                            )
                        }
                    ]
                }
            }
        }
        await self.ws.send(json.dumps(setup_message))
        logger.info(f"Agent {self.name} setup completed.")
        self.task = asyncio.create_task(self.receive_loop())

    async def send_audio(self, pcm_data: bytes):
        if not self.ws:
            return
        base64_audio = base64.b64encode(pcm_data).decode("utf-8")
        msg = {
            "realtimeInput": {
                "mediaChunks": [
                    {
                        "mimeType": "audio/pcm",
                        "data": base64_audio
                    }
                ]
            }
        }
        await self.ws.send(json.dumps(msg))

    async def interrupt(self):
        if not self.ws:
            return
        logger.info(f"Interrupting Agent {self.name}")
        msg = {
            "clientContent": {
                "turns": [],
                "turnComplete": False
            }
        }
        await self.ws.send(json.dumps(msg))
        self.is_speaking = False

    async def receive_loop(self):
        try:
            async for raw_msg in self.ws:
                msg = json.loads(raw_msg)
                
                # Check for server content (audio/text output)
                server_content = msg.get("serverContent")
                if server_content:
                    model_turn = server_content.get("modelTurn")
                    if model_turn:
                        parts = model_turn.get("parts", [])
                        for part in parts:
                            # Handle streaming text transcript
                            if "text" in part:
                                text_chunk = part["text"]
                                await self.orchestrator.broadcast_transcript(self.name, text_chunk)

                            # Handle streaming audio
                            if "inlineData" in part:
                                inline_data = part["inlineData"]
                                mime_type = inline_data.get("mimeType", "")
                                if "audio/pcm" in mime_type:
                                    audio_b64 = inline_data.get("data", "")
                                    audio_bytes = base64.b64decode(audio_b64)
                                    await self.orchestrator.route_agent_audio(self, audio_bytes)

                    # Track turn completion
                    if server_content.get("turnComplete"):
                        self.is_speaking = False
                        logger.info(f"Agent {self.name} finished speaking.")
                        await self.orchestrator.release_speaker(self)

        except asyncio.CancelledError:
            logger.info(f"Agent {self.name} receive loop cancelled.")
        except Exception as e:
            logger.error(f"Error in Agent {self.name} receive loop: {e}")
        finally:
            self.is_speaking = False

    async def close(self):
        if self.task:
            self.task.cancel()
        if self.ws:
            await self.ws.close()
            logger.info(f"Agent {self.name} connection closed.")


class AgentOrchestrator:
    def __init__(self, client_ws, api_key: str):
        self.client_ws = client_ws
        self.api_key = api_key
        self.agents: Dict[str, AgentSession] = {}
        self.lock = asyncio.Lock()
        self.active_speaker = None
        self.is_user_speaking = False
        self.user_silence_timer = None
        self.transcript_history = []

    async def initialize_agents(self, topic: str, agent_a_persona: str, agent_b_persona: str):
        # Configure Agents
        self.agents["Agent_A"] = AgentSession(
            name="Aether_Optimist",
            voice="Puck",
            persona=f"An optimistic, forward-looking tech enthusiast. Debate topic: {topic}. {agent_a_persona}",
            orchestrator=self
        )
        self.agents["Agent_B"] = AgentSession(
            name="Aether_Skeptic",
            voice="Charon",
            persona=f"A cautious, analytical, and highly critical thinker. Debate topic: {topic}. {agent_b_persona}",
            orchestrator=self
        )

        # Connect both to Gemini Bidi endpoint
        await asyncio.gather(
            self.agents["Agent_A"].connect(self.api_key),
            self.agents["Agent_B"].connect(self.api_key)
        )

    def calculate_rms(self, pcm_data: bytes) -> float:
        samples = np.frombuffer(pcm_data, dtype=np.int16)
        if len(samples) == 0:
            return 0.0
        return np.sqrt(np.mean(samples.astype(np.float32) ** 2))

    async def handle_user_audio(self, pcm_chunk: bytes):
        rms = self.calculate_rms(pcm_chunk)
        is_active_speech = rms > 350  # Voice activity threshold

        if is_active_speech:
            # Human speaking intercepts any speaking agent
            if not self.is_user_speaking:
                self.is_user_speaking = True
                await self.interrupt_agents()
                await self.broadcast_state("user_speaking")

            # Reset silence detection timer since user is active
            if self.user_silence_timer:
                self.user_silence_timer.cancel()
            self.user_silence_timer = asyncio.create_task(self.detect_user_silence())

        # Stream ALL user audio chunks (including silence) to both agents
        # This allows Gemini's own VAD to process the silence and trigger responses naturally!
        await asyncio.gather(
            self.agents["Agent_A"].send_audio(pcm_chunk),
            self.agents["Agent_B"].send_audio(pcm_chunk)
        )

    async def detect_user_silence(self):
        # Wait for 1.2 seconds of user silence before marking turn complete
        await asyncio.sleep(1.2)
        self.is_user_speaking = False
        await self.broadcast_state("user_silent")
        logger.info("User has stopped speaking. Letting agents respond...")

    async def interrupt_agents(self):
        async with self.lock:
            # Tell both agents to stop speaking immediately
            await asyncio.gather(
                self.agents["Agent_A"].interrupt(),
                self.agents["Agent_B"].interrupt()
            )
            self.active_speaker = None

    async def release_speaker(self, agent: AgentSession):
        async with self.lock:
            if self.active_speaker == agent:
                self.active_speaker = None
                logger.info(f"Speaker lock released by {agent.name}")

    async def route_agent_audio(self, speaking_agent: AgentSession, audio_bytes: bytes):
        # Simple lock to ensure only one agent gets to output audio to user at a time
        async with self.lock:
            if self.active_speaker and self.active_speaker != speaking_agent:
                # Another agent is already speaking; drop or yield
                return
            
            # If starting a new turn, actively interrupt the other agent
            if not self.active_speaker:
                self.active_speaker = speaking_agent
                speaking_agent.is_speaking = True
                
                other_agent = self.agents["Agent_B"] if speaking_agent.name == "Aether_Optimist" else self.agents["Agent_A"]
                asyncio.create_task(other_agent.interrupt())

        # 1. Send to the human caller
        await self.send_audio_to_client(speaking_agent.name, audio_bytes)

        # 2. Feed it into the other agent's ears so they can hear each other!
        # Since Gemini Live runs at 16kHz input PCM, we resample/downsample if needed.
        # However, Gemini outputs at 24kHz. Let's downsample from 24kHz to 16kHz
        # using a fast numpy downsampler.
        pcm_16k = self.resample_24k_to_16k(audio_bytes)
        
        other_agent = self.agents["Agent_B"] if speaking_agent.name == "Aether_Optimist" else self.agents["Agent_A"]
        await other_agent.send_audio(pcm_16k)

    def resample_24k_to_16k(self, audio_24k: bytes) -> bytes:
        # Convert raw PCM 16-bit bytes to numpy array
        data_24k = np.frombuffer(audio_24k, dtype=np.int16)
        
        # Simple decimation: 24kHz to 16kHz is a ratio of 3:2.
        # We can take 2 samples out of every 3.
        indices = np.round(np.linspace(0, len(data_24k) - 1, int(len(data_24k) * 2 / 3))).astype(int)
        data_16k = data_24k[indices]
        return data_16k.tobytes()

    async def send_audio_to_client(self, agent_name: str, audio_bytes: bytes):
        try:
            # We prefix the packet with metadata or send binary with metadata channel.
            # For simplicity, we send a JSON frame containing the base64 audio to the client,
            # which allows us to bundle the speaking agent's identity.
            payload = {
                "type": "audio",
                "agent": agent_name,
                "data": base64.b64encode(audio_bytes).decode("utf-8")
            }
            await self.client_ws.send_text(json.dumps(payload))
        except Exception as e:
            logger.error(f"Error sending audio to client: {e}")

    async def broadcast_transcript(self, agent_name: str, text: str):
        # Save transcript to history
        if not hasattr(self, 'transcript_history'):
            self.transcript_history = []
        
        # If last entry was the same agent, append. Otherwise create new entry.
        if self.transcript_history and self.transcript_history[-1]["agent"] == agent_name:
            self.transcript_history[-1]["text"] += text
        else:
            self.transcript_history.append({"agent": agent_name, "text": text})

        try:
            payload = {
                "type": "transcript",
                "agent": agent_name,
                "text": text
            }
            await self.client_ws.send_text(json.dumps(payload))
        except Exception as e:
            logger.error(f"Error sending transcript to client: {e}")

    async def broadcast_state(self, state: str):
        try:
            payload = {
                "type": "state",
                "state": state
            }
            await self.client_ws.send_text(json.dumps(payload))
        except Exception as e:
            logger.error(f"Error sending state to client: {e}")

    async def generate_call_summary(self, topic: str) -> str:
        if not self.api_key:
            return "API Key not configured. Cannot generate summary."
        if not hasattr(self, 'transcript_history') or not self.transcript_history:
            return "No conversation history recorded to summarize."
        
        # Format the dialogue history
        dialogue = []
        for entry in self.transcript_history:
            dialogue.append(f"{entry['agent']}: {entry['text']}")
        dialogue_text = "\n".join(dialogue)
        
        prompt = f"""
        You are an expert AI auditor. Analyze the following conversation transcript from a multi-agent meeting on the topic '{topic}'.
        Provide a structured call summary in Markdown. It must include:
        1. **Call Overview & Topic**: A brief summary of the conversation.
        2. **Final Result & Verdict**: What was the outcome, decision, or conclusion? (e.g. in real estate: which property and loan was decided; in interview: was candidate selected and overall feedback).
        3. **Key Points Discussed**: Concise bullet points.
        4. **Action Items / Next Steps**: What are the next steps for the user?
        
        Keep the summary highly professional, structured, and easy to read. Write the summary in the same language as the conversation (e.g., if they spoke Tamil/English mix, write in Tamil/English).
        
        Transcript:
        {dialogue_text}
        """
        
        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={self.api_key}"
        headers = {"Content-Type": "application/json"}
        payload = {
            "contents": [
                {
                    "parts": [
                        {"text": prompt}
                    ]
                }
            ]
        }
        
        try:
            import httpx
            async with httpx.AsyncClient() as client:
                response = await client.post(url, headers=headers, json=payload, timeout=15.0)
                if response.status_code == 200:
                    resp_json = response.json()
                    summary_text = resp_json["candidates"][0]["content"]["parts"][0]["text"]
                    return summary_text
                else:
                    logger.error(f"Gemini API error during summary generation: {response.text}")
                    return f"Failed to generate summary: Server returned HTTP {response.status_code}"
        except Exception as e:
            logger.error(f"Error generating summary: {e}")
            return f"Failed to generate summary: {str(e)}"

    async def send_summary_to_client(self, topic: str):
        await self.broadcast_state("generating_summary")
        summary = await self.generate_call_summary(topic)
        try:
            payload = {
                "type": "summary",
                "data": summary
            }
            await self.client_ws.send_text(json.dumps(payload))
        except Exception as e:
            logger.error(f"Error sending summary to client: {e}")

    async def cleanup(self):
        if self.user_silence_timer:
            self.user_silence_timer.cancel()
        for agent in self.agents.values():
            await agent.close()
        logger.info("All orchestrator agents shut down.")
