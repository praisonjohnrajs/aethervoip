import React, { useEffect, useRef } from "react";

export default function LiveTranscripts({ transcripts }) {
  const containerRef = useRef(null);

  useEffect(() => {
    // Auto scroll to bottom
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [transcripts]);

  // Style configurations for each speaker type
  const speakerConfig = {
    Aether_Optimist: {
      name: "Optimist",
      avatar: "📈",
      bgColor: "rgba(16, 185, 129, 0.08)",
      borderColor: "rgba(16, 185, 129, 0.3)",
      tagBgColor: "rgba(16, 185, 129, 0.15)",
      tagTextColor: "rgb(52, 211, 153)",
    },
    Aether_Skeptic: {
      name: "Skeptic",
      avatar: "🔍",
      bgColor: "rgba(239, 68, 68, 0.08)",
      borderColor: "rgba(239, 68, 68, 0.3)",
      tagBgColor: "rgba(239, 68, 68, 0.15)",
      tagTextColor: "rgb(248, 113, 113)",
    },
    User: {
      name: "You (Human)",
      avatar: "👤",
      bgColor: "rgba(99, 102, 241, 0.08)",
      borderColor: "rgba(99, 102, 241, 0.3)",
      tagBgColor: "rgba(99, 102, 241, 0.15)",
      tagTextColor: "rgb(129, 140, 248)",
    },
  };

  return (
    <div
      ref={containerRef}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        height: "100%",
        overflowY: "auto",
        padding: "16px",
        background: "rgba(10, 10, 12, 0.6)",
        borderRadius: "16px",
        border: "1px solid rgba(255, 255, 255, 0.05)",
        backdropFilter: "blur(12px)",
      }}
    >
      {transcripts.length === 0 ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            height: "100%",
            color: "rgba(255, 255, 255, 0.3)",
            fontSize: "14px",
            fontFamily: "'Outfit', sans-serif",
          }}
        >
          No dialogue spoken yet. Start the call to speak!
        </div>
      ) : (
        transcripts.map((entry, index) => {
          const config = speakerConfig[entry.agent] || speakerConfig.User;
          
          return (
            <div
              key={index}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                padding: "12px 16px",
                borderRadius: "12px",
                background: config.bgColor,
                border: `1px solid ${config.borderColor}`,
                animation: "fadeIn 0.25s ease-out forwards",
                alignSelf: entry.agent === "User" ? "flex-end" : "flex-start",
                maxWidth: "85%",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  fontSize: "12px",
                  fontWeight: "bold",
                  color: config.tagTextColor,
                  fontFamily: "'Outfit', sans-serif",
                }}
              >
                <span>{config.avatar}</span>
                <span>{config.name}</span>
                <span
                  style={{
                    color: "rgba(255, 255, 255, 0.25)",
                    fontWeight: "normal",
                    marginLeft: "auto",
                  }}
                >
                  {entry.time}
                </span>
              </div>
              <div
                style={{
                  color: "rgba(255, 255, 255, 0.9)",
                  fontSize: "14px",
                  lineHeight: "1.5",
                  fontFamily: "'Outfit', sans-serif",
                  wordBreak: "break-word",
                }}
              >
                {entry.text}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
