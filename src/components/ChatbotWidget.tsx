import { useEffect, useRef, useState, type FormEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Cloud,
  Cpu,
  Database,
  Loader2,
  MessageCircle,
  RotateCcw,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  clearIsolatedClientSession,
  runHybridChatTurn,
  type InferenceOrigin,
} from '../services/hybridChatAgent';

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant' | 'error';
  text: string;
  inferenceSource?: InferenceOrigin;
  scriptsCount?: number;
}

function FormattedAssistantMessage({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        h1: ({ children }) => (
          <h3 className="mt-3 mb-1.5 text-sm font-bold text-neutral-900 first:mt-0">
            {children}
          </h3>
        ),
        h2: ({ children }) => (
          <h3 className="mt-3 mb-1.5 text-sm font-bold text-neutral-900 first:mt-0">
            {children}
          </h3>
        ),
        h3: ({ children }) => (
          <h4 className="mt-2.5 mb-1 text-[13px] font-semibold text-neutral-900 first:mt-0">
            {children}
          </h4>
        ),
        h4: ({ children }) => (
          <h5 className="mt-2 mb-1 text-xs font-semibold tracking-wide text-neutral-700 uppercase first:mt-0">
            {children}
          </h5>
        ),
        p: ({ children }) => (
          <p className="mb-2 text-[13.5px] leading-relaxed text-neutral-800 last:mb-0">
            {children}
          </p>
        ),
        ul: ({ children }) => (
          <ul className="my-1.5 list-disc space-y-1 pl-4 text-[13.5px] leading-relaxed text-neutral-800">
            {children}
          </ul>
        ),
        ol: ({ children }) => (
          <ol className="my-1.5 list-decimal space-y-1 pl-4 text-[13.5px] leading-relaxed text-neutral-800">
            {children}
          </ol>
        ),
        li: ({ children }) => <li className="pl-0.5">{children}</li>,
        strong: ({ children }) => (
          <strong className="font-semibold text-neutral-950">{children}</strong>
        ),
        em: ({ children }) => <em className="italic text-neutral-700">{children}</em>,
        hr: () => <hr className="my-2.5 border-neutral-200/80" />,
        blockquote: ({ children }) => (
          <blockquote className="my-2 border-l-2 border-[#C2272C]/60 pl-3 text-xs text-neutral-600 italic">
            {children}
          </blockquote>
        ),
        code: ({ children }) => (
          <code className="rounded bg-neutral-200/75 px-1.5 py-0.5 font-mono text-[11.5px] text-neutral-800">
            {children}
          </code>
        ),
        table: ({ children }) => (
          <div className="my-2.5 overflow-x-auto rounded-xl border border-neutral-200 bg-white shadow-2xs">
            <table className="w-full border-collapse text-left text-xs">{children}</table>
          </div>
        ),
        thead: ({ children }) => (
          <thead className="border-b border-neutral-200 bg-neutral-100/90 text-[11px] font-semibold text-neutral-700">
            {children}
          </thead>
        ),
        tbody: ({ children }) => (
          <tbody className="divide-y divide-neutral-100">{children}</tbody>
        ),
        tr: ({ children }) => (
          <tr className="transition-colors hover:bg-neutral-50/80">{children}</tr>
        ),
        th: ({ children }) => (
          <th className="px-2.5 py-2 whitespace-nowrap font-semibold text-neutral-800">
            {children}
          </th>
        ),
        td: ({ children }) => (
          <td className="px-2.5 py-1.5 whitespace-nowrap text-neutral-700">{children}</td>
        ),
      }}
    >
      {text}
    </ReactMarkdown>
  );
}

export function ChatbotWidget() {
  const { user, token } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const isAdmin = user?.role === 'admin' && Boolean(user?.isAdmin);

  useEffect(() => {
    setMessages([]);
    setInput('');
  }, [user?.email, token]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading, isOpen]);

  const handleSend = async (e?: FormEvent, presetText?: string) => {
    e?.preventDefault();
    const text = (presetText ?? input).trim();
    if (!text || !token || !user || isLoading) return;

    const userMsg: ChatMessage = {
      id: `${Date.now()}-u`,
      sender: 'user',
      text,
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!presetText) setInput('');
    setIsLoading(true);

    try {
      const res = await runHybridChatTurn(text, user, token);
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-a`,
          sender: 'assistant',
          text: res.reply,
          inferenceSource: res.inferenceSource,
          scriptsCount: res.scriptsExecuted?.length || 0,
        },
      ]);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Erreur Firebase AI Logic.';
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-e`,
          sender: 'error',
          text: errMsg,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleReset = () => {
    if (isLoading) return;
    clearIsolatedClientSession(user, token);
    setMessages([]);
  };

  const starterPrompts = isAdmin
    ? [
        'Total des ventes et répartition par statut',
        'Top 5 des produits les plus vendus',
      ]
    : [
        'Produits abordables pour enfants',
        'Articles sans polyester dans la description',
      ];

  return (
    <div className="fixed left-5 bottom-5 z-50 flex flex-col items-start gap-3">
      {isOpen && (
        <section
          aria-label="Chatbot Assistant"
          className="flex h-[32rem] w-[22rem] sm:w-[26rem] flex-col overflow-hidden rounded-2xl border border-neutral-200/90 bg-white shadow-2xl"
        >
          <div className="flex items-center justify-between bg-[#C2272C] px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15">
                {isAdmin ? (
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                ) : (
                  <MessageCircle className="h-4 w-4 shrink-0" />
                )}
              </div>
              <div>
                <h2 className="text-sm font-semibold leading-tight">
                  {isAdmin ? 'Admin Hybrid AI (Nano + Cloud)' : 'Assistant Shopping'}
                </h2>
                {user && (
                  <p className="text-[11px] text-white/80">
                    {isAdmin ? 'On-Device Nano • Fallback Cloud' : 'Firebase AI Cloud'} • {user.email}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1">
              {user && token && messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleReset}
                  title="Nouvelle conversation"
                  aria-label="Réinitialiser la session"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white transition-colors hover:bg-white/15"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Fermer le chatbot"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white transition-colors hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            ref={scrollRef}
            className="flex-1 space-y-3.5 overflow-y-auto bg-neutral-50/40 p-4 text-sm text-neutral-700"
          >
            {!user || !token ? (
              <div className="rounded-2xl border border-neutral-200/70 bg-white p-3.5 text-[13.5px] leading-relaxed text-neutral-700 shadow-2xs">
                Veuillez vous connecter à votre compte client ou administrateur pour démarrer votre session personnelle.
              </div>
            ) : (
              <>
                <div className="rounded-2xl border border-neutral-200/70 bg-white p-3.5 text-[13.5px] leading-relaxed text-neutral-800 shadow-2xs">
                  {isAdmin
                    ? 'Bonjour. Vos requêtes s’exécutent en priorité en local sur Chrome Gemini Nano (avec bascule automatique vers le Cloud).'
                    : 'Bonjour. Je peux vous aider à trouver des produits (prix, matériaux, descriptions) ou suivre vos commandes.'}
                </div>

                {messages.length === 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {starterPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void handleSend(undefined, prompt)}
                        className="cursor-pointer rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-left text-xs text-neutral-700 shadow-2xs transition-colors hover:border-[#C2272C] hover:text-[#C2272C]"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}

                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      msg.sender === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={
                        msg.sender === 'user'
                          ? 'max-w-[84%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-[#C2272C] px-3.5 py-2.5 text-[13.5px] leading-relaxed text-white shadow-xs'
                          : msg.sender === 'error'
                            ? 'max-w-[92%] break-words rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] leading-relaxed text-red-700'
                            : 'w-full max-w-[96%] rounded-2xl rounded-bl-sm border border-neutral-200/80 bg-white px-3.5 py-3 text-neutral-800 shadow-2xs'
                      }
                    >
                      {msg.sender === 'assistant' ? (
                        <FormattedAssistantMessage text={msg.text} />
                      ) : (
                        msg.text
                      )}
                    </div>
                    {msg.sender === 'assistant' && (
                      <div className="mt-1 flex flex-wrap items-center gap-2 px-1 text-[11px] text-neutral-400">
                        {msg.inferenceSource === 'ON_DEVICE' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-600">
                            <Cpu className="h-3 w-3" />
                            On-Device (Gemini Nano)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-neutral-500">
                            <Cloud className="h-3 w-3" />
                            Cloud (Gemini)
                          </span>
                        )}
                        {Boolean(msg.scriptsCount) && (
                          <span className="inline-flex items-center gap-1">
                            <Database className="h-3 w-3" />
                            {msg.scriptsCount} requête{msg.scriptsCount! > 1 ? 's' : ''} DB
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                {isLoading && (
                  <div className="inline-flex items-center gap-2 rounded-2xl border border-neutral-200/80 bg-white px-3.5 py-2.5 text-xs text-neutral-600 shadow-2xs">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C2272C]" />
                    {isAdmin
                      ? 'Inférence hybride (Nano / Cloud) en cours...'
                      : 'Analyse des données en cours...'}
                  </div>
                )}
              </>
            )}
          </div>

          <form
            onSubmit={(e) => void handleSend(e)}
            className="flex items-center gap-2 border-t border-neutral-200 bg-white p-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={!user || !token || isLoading}
              placeholder={
                !user || !token
                  ? 'Connectez-vous pour discuter...'
                  : isAdmin
                    ? 'Posez une question analytique...'
                    : 'Recherchez un produit ou une commande...'
              }
              aria-label="Message du chatbot"
              className="h-10 flex-1 rounded-xl border border-neutral-300 bg-neutral-50 px-3.5 text-sm text-neutral-800 outline-none transition-colors focus:border-[#C2272C] focus:bg-white disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-400"
            />
            <button
              type="submit"
              disabled={!user || !token || isLoading || !input.trim()}
              aria-label="Envoyer"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl bg-[#C2272C] text-white transition-colors hover:bg-[#a62024] disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-400"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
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