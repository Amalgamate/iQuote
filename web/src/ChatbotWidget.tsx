import { useState, useRef, useEffect, type FormEvent } from 'react'
import { apiRequest } from './api'
import './ChatbotWidget.css'

interface Message {
  id: string
  sender: 'ai' | 'user'
  text: string
  action?: {
    label: string
    onClick: () => void
  }
}

interface ChatbotWidgetProps {
  onStartTrial?: () => void
  /**
   * Who the widget is talking to. The endpoint is the same either way — it
   * reads the session and decides whether to share workspace facts — but the
   * greeting and prompts have to match, or a signed-in user is offered
   * "What is included in the trial?".
   */
  audience?: 'visitor' | 'member'
  /**
   * `floating` (the default) pins the launcher to the bottom-right of the
   * viewport. `docked` lets the launcher sit wherever the component is
   * mounted, which is what a page whose content runs the full width needs.
   *
   * The shop's booklist form is that case: its fields run to the edge of a
   * 390px phone, so a floating launcher lands squarely on the textarea the
   * parent is typing into. Docked, the launcher sits in the action bar's own
   * row and covers nothing.
   */
  variant?: 'floating' | 'docked'
}

export default function ChatbotWidget({ onStartTrial, audience = 'visitor', variant = 'floating' }: ChatbotWidgetProps) {
  const isMember = audience === 'member'
  const [isOpen, setIsOpen] = useState(false)
  const [hasUnread, setHasUnread] = useState(true)
  const [input, setInput] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const [messages, setMessages] = useState<Message[]>(() => [
    {
      id: 'welcome-1',
      sender: 'ai',
      text: isMember
        ? "👋 Hi! I'm iQ Assistant. I can explain how iQuote works and share your workspace totals. For drafting quotes or editing records, use the assistant inside your dashboard."
        : "👋 Hi! I'm iQ Assistant. Ask me how iQuote handles quotes, customer requests, and business workflows."
    }
  ])

  const messagesEndRef = useRef<HTMLDivElement>(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    if (isOpen) {
      scrollToBottom()
      setHasUnread(false)
    }
  }, [isOpen, messages, isTyping])

  const handleSend = async (textToSend?: string) => {
    const query = (textToSend ?? input).trim()
    if (!query || isTyping) return

    const userMsg: Message = {
      id: 'user-' + Date.now(),
      sender: 'user',
      text: query
    }

    const priorMessages = messages.filter((message) => message.sender !== 'ai' || message.id !== 'welcome-1').slice(-6)
    setMessages(prev => [...prev, userMsg])
    if (!textToSend) setInput('')
    setIsTyping(true)

    try {
      const result = await apiRequest<{ reply: string }>('/api/assistant/public-chat', {
        method: 'POST',
        body: JSON.stringify({ text: query, conversation: priorMessages.map((message) => ({ role: message.sender === 'ai' ? 'assistant' : 'user', content: message.text })) }),
      })
      setMessages(prev => [...prev, { id: 'ai-' + Date.now(), sender: 'ai', text: result.reply }])
    } catch (requestError) {
      setMessages(prev => [...prev, { id: 'ai-error-' + Date.now(), sender: 'ai', text: requestError instanceof Error ? requestError.message : 'The assistant is unavailable right now. Please try again shortly.' }])
    } finally {
      setIsTyping(false)
    }
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    void handleSend()
  }

  const quickPrompts = isMember
    ? [
        'How many quotes do I have?',
        'How do customers approve quotes?',
        'Can I customize currencies & VAT?',
        'Where do I draft a quote?'
      ]
    : [
        'How do clients approve quotes?',
        'What is included in the trial?',
        'Can I customize currencies & VAT?',
        'How does quote tracking work?'
      ]

  return (
    <div className={`iq-chatbot-root iq-chatbot-root--${variant}`}>
      {/* Pop-up Greeting Teaser when closed */}
      {!isOpen && hasUnread && (
        <div className="iq-chat-teaser" onClick={() => setIsOpen(true)}>
          <span className="teaser-dot" />
          <p>{isMember ? <>Need help? <b>Ask iQ Assistant</b></> : <>Questions about iQuote? <b>Ask AI Assistant</b></>}</p>
          <button 
            type="button" 
            className="teaser-close" 
            aria-label="Dismiss teaser"
            onClick={(e) => { e.stopPropagation(); setHasUnread(false); }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Floating Toggle Button */}
      <button 
        type="button" 
        className={`iq-chat-launcher ${isOpen ? 'active' : ''}`}
        onClick={() => setIsOpen(!isOpen)}
        aria-label={isOpen ? "Close iQ Assistant" : "Open iQ Assistant"}
      >
        {isOpen ? (
          <span className="launcher-close-icon">✕</span>
        ) : (
          <div className="launcher-icon-wrap">
            <span className="launcher-icon" aria-hidden="true">iQ</span>
          </div>
        )}
      </button>

      {/* Chat Window Panel */}
      {isOpen && (
        <section className="iq-chat-window" aria-label="iQ Assistant Chatbot">
          {/* Header */}
          <header className="iq-chat-header">
            <div className="iq-chat-bot-info">
              <div className="iq-chat-avatar">
                <span>iQ</span>
                <span className="iq-avatar-online" />
              </div>
              <div>
                <b>iQ Assistant</b>
                <small><span className="status-live-dot" /> {isMember ? 'Product help · Online' : 'AI Quoting Specialist · Online'}</small>
              </div>
            </div>
            {onStartTrial && <button type="button" className="iq-chat-start-btn" onClick={() => { onStartTrial(); setIsOpen(false) }}>Get started</button>}
            <button 
              type="button" 
              className="iq-chat-close-btn" 
              onClick={() => setIsOpen(false)}
              aria-label="Close chat"
            >
              ✕
            </button>
          </header>

          {/* Messages Area */}
          <div className="iq-chat-messages">
            {messages.map(msg => (
              <div key={msg.id} className={`iq-chat-row ${msg.sender}`}>
                {msg.sender === 'ai' && (
                  <div className="iq-msg-avatar">✨</div>
                )}
                <div className="iq-chat-bubble">
                  <p>{msg.text}</p>
                  {msg.action && (
                    <button 
                      type="button" 
                      className="iq-bubble-action-btn"
                      onClick={() => {
                        msg.action?.onClick()
                        setIsOpen(false)
                      }}
                    >
                      {msg.action.label} <span>↗</span>
                    </button>
                  )}
                </div>
              </div>
            ))}

            {isTyping && (
              <div className="iq-chat-row ai">
                <div className="iq-msg-avatar">✨</div>
                <div className="iq-chat-bubble iq-typing-bubble">
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Quick Prompts */}
          <div className="iq-chat-quick-prompts">
            {quickPrompts.map(prompt => (
              <button 
                key={prompt} 
                type="button" 
                className="iq-prompt-chip"
                onClick={() => void handleSend(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Input Form */}
          <form className="iq-chat-input-bar" onSubmit={handleSubmit}>
            <input 
              type="text" 
              value={input} 
              onChange={e => setInput(e.target.value)}
              placeholder="Ask about iQuote..."
              aria-label="Message input"
              disabled={isTyping}
            />
            <button 
              type="submit" 
              className="iq-chat-send-btn" 
              disabled={!input.trim() || isTyping}
              aria-label="Send message"
            >
              <span>↑</span>
            </button>
          </form>
        </section>
      )}
    </div>
  )
}
