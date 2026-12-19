// Floating FAQ chatbot (owner: Member B). No AI: fixed questions, fixed answers.
// Drop <ChatbotWidget /> into PublicLayout (A's file) once it exists.

import { useEffect, useRef, useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { faqItems } from '../../lib/faqItems';

export default function ChatbotWidget() {
  const [open, setOpen] = useState(false);
  // Each message is { from: 'bot' | 'user', text }
  const [messages, setMessages] = useState([
    { from: 'bot', text: 'Hi! I am the FirstGear helper. Tap a question below.' },
  ]);
  const bottomRef = useRef(null);

  // Tapping a question adds the question (user bubble) and the answer (bot bubble)
  function ask(item) {
    setMessages((prev) => [
      ...prev,
      { from: 'user', text: item.question },
      { from: 'bot', text: item.answer },
    ]);
  }

  // Keep the newest message in view
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  return (
    <div className="fixed bottom-4 right-4 z-50">
      {open && (
        <div className="mb-3 flex h-[28rem] w-80 max-w-[calc(100vw-2rem)] flex-col rounded-xl border border-border bg-surface shadow-lg">
          {/* header */}
          <div className="flex items-center justify-between rounded-t-xl bg-primary px-4 py-3 text-white">
            <span className="font-semibold">FirstGear helper</span>
            <button onClick={() => setOpen(false)} aria-label="Close chat">
              <X size={20} />
            </button>
          </div>

          {/* conversation */}
          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.from === 'user' ? 'justify-end' : 'justify-start'}`}>
                <p
                  className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${
                    m.from === 'user' ? 'bg-primary text-white' : 'bg-background text-ink'
                  }`}
                >
                  {m.text}
                </p>
              </div>
            ))}
            <div ref={bottomRef} />
          </div>

          {/* question buttons */}
          <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto border-t border-border p-3">
            {faqItems.map((item) => (
              <button
                key={item.id}
                onClick={() => ask(item)}
                className="rounded-full border border-primary px-3 py-1 text-xs text-primary hover:bg-primary hover:text-white"
              >
                {item.question}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* floating round button */}
      <button
        onClick={() => setOpen((o) => !o)}
        className="ml-auto flex h-14 w-14 items-center justify-center rounded-full bg-accent text-white shadow-lg hover:opacity-90"
        aria-label="Open FAQ chat"
      >
        {open ? <X size={24} /> : <MessageCircle size={24} />}
      </button>
    </div>
  );
}
