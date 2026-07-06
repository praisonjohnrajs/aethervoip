import React, { useEffect, useRef } from "react";

export default function AudioVisualizer({ isActive, color = "rgba(99, 102, 241, 1)" }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let animationFrameId;

    const width = canvas.width = canvas.offsetWidth;
    const height = canvas.height = canvas.offsetHeight;

    let phase = 0;
    const lines = 4; // number of wave lines

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      phase += isActive ? 0.15 : 0.02;

      for (let i = 0; i < lines; i++) {
        ctx.beginPath();
        
        // Multipliers for varying wavelengths
        const amplitude = isActive 
          ? (height / 3.5) * (1 - i / lines) 
          : 2; // Flat line when inactive with a tiny hum
          
        ctx.lineWidth = i === 0 ? 3 : 1;
        
        // Dynamic opacity based on layer
        const baseColor = color.replace("1)", `${0.8 - i * 0.25})`);
        ctx.strokeStyle = baseColor;
        
        // Draw sine wave
        for (let x = 0; x < width; x++) {
          // Normalize x
          const normX = x / width;
          
          // Fade wave out towards the edges (sine envelope)
          const envelope = Math.sin(normX * Math.PI);
          
          const freq = 6 + i * 2;
          const y = (height / 2) + Math.sin(normX * freq + phase + i) * amplitude * envelope;
          
          if (x === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }
        
        // Add neon shadow
        if (isActive && i === 0) {
          ctx.shadowBlur = 15;
          ctx.shadowColor = color;
        } else {
          ctx.shadowBlur = 0;
        }
        
        ctx.stroke();
      }

      animationFrameId = requestAnimationFrame(draw);
    };

    draw();

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [isActive, color]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: "100%",
        height: "60px",
        display: "block",
        background: "transparent",
      }}
    />
  );
}
