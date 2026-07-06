import os
import json
import logging
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
from orchestrator import AgentOrchestrator

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("AetherBackend")

# Load env file dynamically relative to main.py
current_dir = os.path.dirname(os.path.abspath(__file__))
env_path = os.path.join(current_dir, ".env")
load_dotenv(env_path)

api_key = os.getenv("GEMINI_API_KEY")
if not api_key:
    logger.warning("GEMINI_API_KEY is not set in environment or .env file.")

from database import init_db

app = FastAPI(title="AetherVoIP Backend")

@app.on_event("startup")
def startup_event():
    init_db()

# Enable CORS for frontend development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
def health_check():
    return {"status": "ok", "gemini_key_set": bool(api_key)}

@app.websocket("/ws/call")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    logger.info("Client connected via WebSocket.")
    
    orchestrator = None
    try:
        # Wait for the setup configuration message from frontend
        setup_data = await websocket.receive_text()
        setup_config = json.loads(setup_data)
        
        topic = setup_config.get("topic", "The Future of Artificial Intelligence")
        agent_a_persona = setup_config.get("agent_a_persona", "You think AI will solve all major human issues.")
        agent_b_persona = setup_config.get("agent_b_persona", "You believe AI poses severe existential risks and should be heavily regulated.")
        
        logger.info(f"Initializing agents for topic: {topic}")
        
        # Initialize Orchestrator and Agents
        orchestrator = AgentOrchestrator(websocket, api_key)
        await orchestrator.initialize_agents(topic, agent_a_persona, agent_b_persona)
        
        # Send ready confirmation to client
        await websocket.send_text(json.dumps({
            "type": "state",
            "state": "ready",
            "message": "Agents are connected and ready to speak!"
        }))
        
        # Audio loop
        while True:
            # Check if message is text (e.g. state changes) or binary (user microphone PCM chunks)
            message = await websocket.receive()
            
            if "bytes" in message:
                raw_pcm = message["bytes"]
                if orchestrator:
                    await orchestrator.handle_user_audio(raw_pcm)
            elif "text" in message:
                text_msg = json.loads(message["text"])
                if text_msg.get("type") == "interrupt":
                    await orchestrator.interrupt_agents()
                elif text_msg.get("type") == "end_call":
                    logger.info("Client requested end call.")
                    if orchestrator:
                        await orchestrator.send_summary_to_client(topic)
                    break

    except WebSocketDisconnect:
        logger.info("Client disconnected.")
    except Exception as e:
        logger.error(f"Error in backend WebSocket loop: {e}", exc_info=True)
    finally:
        if orchestrator:
            await orchestrator.cleanup()
        try:
            await websocket.close()
        except:
            pass
        logger.info("WebSocket connection cleanup complete.")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
