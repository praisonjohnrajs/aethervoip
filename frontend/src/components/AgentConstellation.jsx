import React, { useRef, useEffect } from "react";

export default function AgentConstellation({ userState, agentAState, agentBState }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let animationFrameId;

    let width = canvas.width = canvas.offsetWidth;
    let height = canvas.height = canvas.offsetHeight;

    // Handle resize
    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = canvas.offsetWidth;
      height = canvas.height = canvas.offsetHeight;
    };
    window.addEventListener("resize", handleResize);

    // Node configuration
    const nodes = {
      user: {
        x: width / 2,
        y: height - 80,
        radius: 35,
        color: "rgba(99, 102, 241, 1)", // Indigo
        glowColor: "rgba(99, 102, 241, 0.4)",
        label: "You (Human)",
      },
      agentA: {
        x: width / 3 - 20,
        y: height / 2.3,
        radius: 45,
        color: "rgba(16, 185, 129, 1)", // Emerald (Optimist)
        glowColor: "rgba(16, 185, 129, 0.4)",
        label: "Optimist",
      },
      agentB: {
        x: (width * 2) / 3 + 20,
        y: height / 2.3,
        radius: 45,
        color: "rgba(239, 68, 68, 1)", // Rose (Skeptic)
        glowColor: "rgba(239, 68, 68, 0.4)",
        label: "Skeptic",
      },
    };

    let angle = 0;

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      angle += 0.02;

      // Update positions based on current width/height
      nodes.user.x = width / 2;
      nodes.user.y = height - 80;
      nodes.agentA.x = width / 3.2;
      nodes.agentA.y = height / 2.3;
      nodes.agentB.x = (width * 2.2) / 3.2;
      nodes.agentB.y = height / 2.3;

      // Draw background network connection lines
      ctx.beginPath();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.05)";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.moveTo(nodes.user.x, nodes.user.y);
      ctx.lineTo(nodes.agentA.x, nodes.agentA.y);
      ctx.lineTo(nodes.agentB.x, nodes.agentB.y);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]); // Reset dash

      // Helper to draw nodes
      const drawNode = (node, status, level = 0, index) => {
        const isSpeaking = status === "speaking";
        const isThinking = status === "thinking";
        
        ctx.save();
        
        // Draw pulsing glow ring
        let glowRadius = node.radius + 5;
        if (isSpeaking) {
          glowRadius += Math.sin(angle * 10) * 12 * (level || 1) + 8;
        } else {
          glowRadius += Math.sin(angle * 2) * 4;
        }
        
        ctx.beginPath();
        ctx.arc(node.x, node.y, glowRadius, 0, Math.PI * 2);
        ctx.fillStyle = isSpeaking ? node.glowColor : "rgba(255,255,255,0.02)";
        ctx.fill();

        // Draw thinking rotating dashes
        if (isThinking) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, node.radius + 8, 0, Math.PI * 2);
          ctx.strokeStyle = node.color;
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 8]);
          ctx.translate(node.x, node.y);
          ctx.rotate(angle * 3);
          ctx.translate(-node.x, -node.y);
          ctx.stroke();
          ctx.restore();
          ctx.save();
        }

        // Draw solid node
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        
        // Shadow/Glow effect
        ctx.shadowColor = node.color;
        ctx.shadowBlur = isSpeaking ? 25 : 10;
        ctx.fillStyle = "#0a0a0c";
        ctx.strokeStyle = node.color;
        ctx.lineWidth = 3;
        ctx.fill();
        ctx.stroke();

        // Draw inner dot
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius * 0.4, 0, Math.PI * 2);
        ctx.fillStyle = node.color;
        ctx.shadowBlur = 0;
        ctx.fill();

        // Draw status indicators
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 13px 'Outfit', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(node.label, node.x, node.y + node.radius + 24);

        // Status text (listening, thinking, speaking)
        ctx.fillStyle = isSpeaking 
          ? "#ffffff" 
          : isThinking 
          ? "rgba(255,255,255,0.5)" 
          : "rgba(255,255,255,0.3)";
        ctx.font = "11px 'Outfit', sans-serif";
        ctx.fillText(status.toUpperCase(), node.x, node.y + node.radius + 40);

        ctx.restore();
      };

      // Draw all nodes
      drawNode(nodes.user, userState, 0.5, 0);
      drawNode(nodes.agentA, agentAState.state, agentAState.level, 1);
      drawNode(nodes.agentB, agentBState.state, agentBState.level, 2);

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener("resize", handleResize);
    };
  }, [userState, agentAState, agentBState]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", minHeight: "350px" }}>
      <canvas
        ref={canvasRef}
        style={{
          width: "100%",
          height: "100%",
          display: "block",
          background: "radial-gradient(circle at 50% 50%, #111116 0%, #060608 100%)",
          borderRadius: "16px",
          border: "1px solid rgba(255, 255, 255, 0.05)",
        }}
      />
    </div>
  );
}
