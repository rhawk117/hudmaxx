declare module 'claude-code' {
    interface Usage {
        input: number;
        cacheRead: number;
        cacheWrite5m: number;
        cacheWrite1h: number;
        output: number;
    }

    interface RequestSample extends Usage {
        at: number;
        model: string | null;
        apiMs: number;
        agentId: string | null;
    }

    interface ReplyStats {
        key: string;
        turn: number;
        model: string | null;
        effort: string | null;
        isThinking: boolean;
        usage: Usage;
        apiMs: number;
        agentId: string | null;
        rows: string[];
    }

    interface RateLimit {
        kind: string;
        percentUsed: number;
        resetsAt: number | null;
    }

    interface ToolCall {
        id: string;
        at: number;
        turn: number;
        agentId: string | null;
        tool: string;
        target: string;
        result: string;
        sinceTurnMs: number | null;
        durationMs: number | null;
        status: 'running' | 'ok' | 'failed';
        error: string | null;
        fingerprint: string;
    }

    interface AgentCall {
        id: string;
        tool: string;
        target: string;
        state: 'running' | 'done' | 'failed';
        startedAt: number;
        durationMs: number | null;
    }

    interface AgentFacts {
        id: string;
        spawnId?: string;
        recent?: AgentCall[];
        name: string;
        type: string;
        model: string | null;
        startedAt: number;
        endedAt: number | null;
        currentTool: string | null;
        currentTarget: string | null;
    }

    interface PendingPermission {
        toolUseId: string;
        tool: string;
        touches: string[];
        usesNetwork: boolean;
        risk: 'low' | 'medium' | 'high';
        agentId: string | null;
        open: boolean;
        summary: string;
        reason: string | null;
        rule: string | null;
        askedAt: number;
        seenCount: number;
        seenLastAt: number | null;
        agentName: string | null;
    }

    interface StoredAnswer {
        key: string;
        at: number;
        question: string;
        options: string[];
        answer: string;
    }

    interface SessionState {
        version: string | null;
        model: string | null;
        sessionName: string | null;
        startedAt: number | null;
        isFastMode: boolean | null;
    }

    interface TurnState {
        number: number;
        turnId: string | null;
        startedAt: number | null;
        isRunning: boolean;
        lastWallMs: number | null;
        totalWallMs: number;
    }

    interface StepState {
        model: string | null;
        effort: string | null;
        isThinking: boolean;
        phase: 'idle' | 'thinking' | 'writing' | 'tool';
        requestCount: number;
        apiMs: number;
        totals: Usage;
        last: Usage | null;
        lastRequestAt: number | null;
        requests: RequestSample[];
    }

    interface AutoCompact {
        isEnabled: boolean;
        thresholdTokens: number | null;
    }

    interface MeasureState {
        contextTokens: number | null;
        contextWindow: number | null;
        contextPercent: number | null;
        limits: RateLimit[];
        costUsd: number | null;
        baselineCostUsd: number | null;
        autoCompact: AutoCompact | null;
        linesAdded: number | null;
        linesRemoved: number | null;
        samples: {
            context: number[];
            cost: number[];
            fiveHour: number[];
            sevenDay: number[];
        };
    }

    interface GitState {
        branch: string | null;
        ahead: number | null;
        isDirty: boolean | null;
        changed: number | null;
        untracked: number | null;
        prState: string | null;
        prNumber: number | null;
        prCheckedAt: number | null;
    }

    interface ToolsState {
        feed: ToolCall[];
        fingerprints: Record<string, number>;
        loop: { tool: string; count: number } | null;
    }

    interface PaneState {
        tab: 'tools' | 'cache' | 'agents' | 'limits';
        isOpen: boolean;
        isPlaced: boolean | null;
    }

    interface PermissionState {
        pending: PendingPermission | null;
        approvals: number;
    }

    interface QuestionsState {
        count: number;
        recent: StoredAnswer[];
    }

    interface ToastsState {
        lastMissAt: number | null;
        coldWarnedFor: number | null;
        loopWarnedTurn: number | null;
        isPaceWarned: boolean;
    }

    interface PersistState {
        sessionId: string | null;
    }

    interface TickState {
        at: number;
    }

    interface FrameState {
        n: number;
    }

    interface PluginState {
        hudmaxx: {
            session: SessionState;
            turn: TurnState;
            step: StepState;
            replies: ReplyStats[];
            pendingRows: string[];
            measure: MeasureState;
            git: GitState;
            tools: ToolsState;
            agents: AgentFacts[];
            pane: PaneState;
            permission: PermissionState;
            questions: QuestionsState;
            mermaid: Record<string, string>;
            toasts: ToastsState;
            persist: PersistState;
            tick: TickState;
            frame: FrameState;
        };
    }
}
