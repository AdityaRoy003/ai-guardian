import React, { useState } from 'react';
import { MessageSquare, Send, Mic, X } from 'lucide-react';
import { GuardianBrandLogo } from './Logos';

export default function CopilotWidget({ role, onAction, notify }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [messages, setMessages] = useState([
    {
      sender: 'bot',
      text: "AI Guardian Copilot ready. Ask about fire/gas/knife safety protocols, geofence zones, or say 'open webcam' or 'start recording'.",
    },
  ]);

  const sendQuery = async (textToSend) => {
    const query = (textToSend ?? input).trim();
    if (!query) return;

    setMessages((prev) => [...prev, { sender: 'user', text: query }]);
    if (!textToSend) setInput('');

    try {
      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, role }),
      });
      const data = await res.json();
      setMessages((prev) => [...prev, { sender: 'bot', text: data.reply }]);
      if (data.action) onAction?.(data.action);
    } catch {
      setMessages((prev) => [...prev, { sender: 'bot', text: 'Unable to reach AI Guardian backend.' }]);
    }
  };

  const activateVoice = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      notify?.('Web Speech API is unavailable in this browser. Type your command below.', 'warning');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-US';
    setListening(true);
    rec.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setListening(false);
      sendQuery(transcript);
    };
    rec.onerror = () => {
      setListening(false);
      notify?.('Could not recognize speech audio.', 'warning');
    };
    rec.onend = () => setListening(false);
    rec.start();
  };

  return (
    <div className="copilot-anchor">
      {open && (
        <div className="glass-card copilot-panel">
          <div className="copilot-header">
            <div className="title-with-icon">
              <GuardianBrandLogo size={26} />
              <div>
                <strong>AI Guardian Copilot</strong>
                <span>Safety & Voice Command</span>
              </div>
            </div>
            <button type="button" className="icon-btn" onClick={() => setOpen(false)}>
              <X size={16} />
            </button>
          </div>

          <div className="copilot-messages">
            {messages.map((m, idx) => (
              <div key={idx} className={`chat-bubble ${m.sender}`}>
                {m.text}
              </div>
            ))}
          </div>

          <div className="copilot-chips">
            {['Fire protocol', 'Check geofence', 'Open webcam', 'Toggle edge AI'].map((chip) => (
              <button key={chip} type="button" className="mini-chip-btn" onClick={() => sendQuery(chip)}>
                {chip}
              </button>
            ))}
          </div>

          <form
            className="copilot-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              sendQuery();
            }}
          >
            <input
              type="text"
              placeholder="Ask safety copilot..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button
              type="button"
              className={`icon-btn ${listening ? 'listening' : ''}`}
              title="Voice Command"
              onClick={activateVoice}
            >
              <Mic size={16} />
            </button>
            <button type="submit" className="icon-btn primary" title="Send">
              <Send size={16} />
            </button>
          </form>
        </div>
      )}

      <button type="button" className="copilot-fab" onClick={() => setOpen((v) => !v)}>
        <MessageSquare size={20} />
        <span>AI Copilot</span>
      </button>
    </div>
  );
}
