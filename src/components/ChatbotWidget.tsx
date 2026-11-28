import { useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';

export function ChatbotWidget() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="fixed right-5 bottom-5 z-50 flex flex-col items-end gap-3">
      {isOpen && (
        <section
          aria-label="Chatbot Assistant"
          className="w-80 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-xl"
        >
          <div className="flex items-center justify-between bg-[#C2272C] px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-4 w-4 shrink-0" />
              <h2 className="text-sm font-semibold">Assistant Service</h2>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Fermer le chatbot"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white transition-colors hover:bg-white/15"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-3 p-4 text-sm text-neutral-700">
            <div className="rounded-xl bg-neutral-100 p-3 text-neutral-800">
              Bonjour. L&apos;assistant conversationnel sera déployé prochainement sur cette
              interface.
            </div>
            <p className="text-xs text-neutral-500">
              En attente de connexion au service de messagerie.
            </p>
          </div>

          <div className="flex items-center gap-2 border-t border-neutral-200 bg-neutral-50 p-3">
            <input
              type="text"
              disabled
              placeholder="Bientôt disponible..."
              aria-label="Message du chatbot"
              className="h-10 flex-1 rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-400 outline-none disabled:cursor-not-allowed"
            />
            <button
              type="button"
              disabled
              aria-label="Envoyer"
              className="flex h-10 w-10 items-center justify-center rounded-lg bg-neutral-200 text-neutral-400 disabled:cursor-not-allowed"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={isOpen ? 'Fermer le chatbot' : 'Ouvrir le chatbot'}
        aria-expanded={isOpen}
        className="flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-[#C2272C] text-white shadow-lg transition-transform duration-150 hover:scale-105 hover:bg-[#a62024] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2272C]"
      >
        {isOpen ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
      </button>
    </div>
  );
}
