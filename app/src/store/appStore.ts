import { create } from "zustand";
import { Message, Session, Project, Panel, ToolOutput } from "../types";

interface AppState {
  currentProject: Project | null;
  sessions: Session[];
  currentSession: Session | null;
  isConnected: boolean;
  isThinking: boolean;
  visiblePanels: Set<Panel>;
  contextPanelWidth: number;
  toolPanelWidth: number;
  selectedProvider: string;
  selectedModel: string;
  temperature: number;
  showCommandPalette: boolean;
  showSettings: boolean;
  showAbout: boolean;
  toolOutputs: ToolOutput[];

  setCurrentProject: (project: Project | null) => void;
  setCurrentSession: (session: Session | null) => void;
  addMessage: (message: Message) => void;
  setIsConnected: (connected: boolean) => void;
  setIsThinking: (thinking: boolean) => void;
  togglePanel: (panel: Panel) => void;
  setProvider: (provider: string) => void;
  setModel: (model: string) => void;
  setTemperature: (temp: number) => void;
  setShowCommandPalette: (show: boolean) => void;
  setShowSettings: (show: boolean) => void;
  setShowAbout: (show: boolean) => void;
  addToolOutput: (output: ToolOutput) => void;
  clearToolOutputs: () => void;
  updateMessage: (id: string, updates: Partial<Message>) => void;
  appendToken: (messageId: string, token: string) => void;
}

export const useAppStore = create<AppState>((set) => ({
  currentProject: null,
  sessions: [],
  currentSession: null,
  isConnected: false,
  isThinking: false,
  visiblePanels: new Set<Panel>(["context", "conversation", "toolOutput"]),
  contextPanelWidth: 280,
  toolPanelWidth: 400,
  selectedProvider: "anthropic",
  selectedModel: "claude-sonnet-4-20250514",
  temperature: 0.7,
  showCommandPalette: false,
  showSettings: false,
  showAbout: false,
  toolOutputs: [],

  setCurrentProject: (project) => set({ currentProject: project }),
  setCurrentSession: (session) => set({ currentSession: session }),
  
  addMessage: (message) => set((state) => {
    if (!state.currentSession) return state;
    return {
      currentSession: {
        ...state.currentSession,
        messages: [...state.currentSession.messages, message],
      },
    };
  }),

  setIsConnected: (connected) => set({ isConnected: connected }),
  setIsThinking: (thinking) => set({ isThinking: thinking }),

  togglePanel: (panel) => set((state) => {
    const newPanels = new Set(state.visiblePanels);
    if (newPanels.has(panel)) {
      newPanels.delete(panel);
    } else {
      newPanels.add(panel);
    }
    return { visiblePanels: newPanels };
  }),

  setProvider: (provider) => set({ selectedProvider: provider }),
  setModel: (model) => set({ selectedModel: model }),
  setTemperature: (temp) => set({ temperature: temp }),
  setShowCommandPalette: (show) => set({ showCommandPalette: show }),
  setShowSettings: (show) => set({ showSettings: show }),
  setShowAbout: (show) => set({ showAbout: show }),

  addToolOutput: (output) => set((state) => ({
    toolOutputs: [...state.toolOutputs, output],
  })),

  clearToolOutputs: () => set({ toolOutputs: [] }),

  updateMessage: (id, updates) => set((state) => {
    if (!state.currentSession) return state;
    return {
      currentSession: {
        ...state.currentSession,
        messages: state.currentSession.messages.map((m) =>
          m.id === id ? { ...m, ...updates } : m
        ),
      },
    };
  }),

  appendToken: (messageId, token) => set((state) => {
    if (!state.currentSession) return state;
    return {
      currentSession: {
        ...state.currentSession,
        messages: state.currentSession.messages.map((m) =>
          m.id === messageId
            ? { ...m, content: m.content + token }
            : m
        ),
      },
    };
  }),
}));