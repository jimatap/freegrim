export type TeamType =
  | 'citizen'
  | 'stranger'
  | 'accomplice'
  | 'fiend'
  | 'wanderer'
  | 'myth';

export type NightActionKind =
  | 'pick_players'
  | 'pick_roles'
  | 'show_number'
  | 'yes_no'
  | 'show_info'
  | 'grimoire_peek';

export type NightActionReply = 'yes_no' | 'number' | 'role' | 'players';

export interface NightAction {
  kind: NightActionKind;
  count?: number;
  minCount?: number;
  maxCount?: number;
  prompt?: string;
  reply?: NightActionReply;
}

export interface SetupModifier {
  kind: 'team_delta';
  team: string;
  replaces?: string;
  delta?: number;
  choices?: number[];
}

export interface StatusEffect {
  label: string;
  description?: string;
  iconKey?: string;
  color?: string;
}

export interface ReminderStyle {
  iconKey?: string;
  color?: string;
}

export interface Role {
  id: string;
  name: string;
  team: TeamType;
  subtype?: 'rule' | 'variant';
  ability: string;
  firstNight: number;
  firstNightReminder: string;
  firstNightAction?: NightAction;
  otherNight: number;
  otherNightReminder: string;
  otherNightAction?: NightAction;
  reminders: string[];
  reminderDescriptions?: Record<string, string>;
  reminderStyles?: Record<string, ReminderStyle>;
  setup: boolean;
  setupModifiers?: SetupModifier[];
  disguiseTeams?: TeamType[];
  iconKey: string;
  imageUrl?: string;
}

export interface Jinx {
  role1: string;
  role2: string;
  reason: string;
}

export type VotingRule =
  | 'on_the_block'
  | 'strict_majority'
  | 'half_up'
  | 'plurality';

export interface Script {
  id: string;
  name: string;
  author: string;
  difficulty: string;
  description: string;
  accentColor: string;
  storytellerTitle?: string;
  votingRule?: VotingRule;
  distributions?: Record<string, Record<string, number>>;
  overflowTeam?: string;
  roles: Role[];
  jinxes?: Jinx[];
  statuses?: StatusEffect[];
}

export interface ScriptSummary {
  id: string;
  name: string;
  author: string;
  difficulty: string;
  description: string;
  accentColor: string;
  roleCount: number;
}

export interface ReminderToken {
  id: string;
  label: string;
  color: string;
  iconKey?: string;
  roleId?: string;
  isCustom?: boolean;
}

export interface Player {
  id: string;
  name: string;
  pronouns?: string;
  avatarUrl?: string;
  waxSealColor?: WaxSealColorId;
  speakingColor?: SpeakingColorId;
  nameplateTheme?: NameplateThemeId;
  nameplateStyle?: NameplateStyleId;
  supporterTier?: MembershipTier;
  seat: number;
  isEmpty?: boolean;
  isStoryteller: boolean;
  isDead: boolean;
  diedPhase?: 'day' | 'night' | '';
  diedDay?: number;
  hasGhostVote: boolean;
  roleId?: string;
  perceivedRoleId?: string;
  roleRevealed?: boolean;
  alignment?: 'good' | 'evil';
  handRaised: boolean;
  connected: boolean;
  isBrb?: boolean;
  isDeparted?: boolean;
  isSilentWitness?: boolean;
  reminders?: ReminderToken[];
}

export interface WhisperMessage {
  id: string;
  senderId: string;
  senderName: string;
  recipientIds: string[];
  threadKey: string;
  threadLabel: string;
  isPublic?: boolean;
  body: string;
  timestamp: number;
}

export interface WhisperPulse {
  id: string;
  fromSeatId: string;
  toSeatId: string;
  scale: number;
  style?: string;
  timestamp: number;
}

export type GameSlot = 'hearth' | 'shadow';

export interface PlayerGameState {
  isDead: boolean;
  diedPhase?: 'day' | 'night' | '';
  diedDay?: number;
  hasGhostVote: boolean;
  roleId?: string;
  perceivedRoleId?: string;
  roleRevealed?: boolean;
  alignment?: 'good' | 'evil';
  isDeparted?: boolean;
  isSilentWitness?: boolean;
  reminders?: ReminderToken[];
}

export interface ExecutionBlock {
  day: number;
  playerId?: string;
  playerName?: string;
  votes: number;
  tied?: boolean;
}

export type CustomNightSchedule = 'tonight' | 'first' | 'other' | 'all';
export type CustomNightActionKind = 'show_info' | 'pick_players' | 'pick_roles' | 'yes_no';

export interface CustomNightStep {
  id: string;
  title: string;
  sourceRoleId?: string;
  targetPlayerId?: string;
  schedule: CustomNightSchedule;
  order: number;
  reminder?: string;
  actionKind?: CustomNightActionKind;
  actionCount?: number;
  message?: string;
  attachRoleIds?: string[];
  attachPlayerIds?: string[];
  createdBy?: string;
}

export interface ShadowGameState {
  script: Script;
  dayNumber: number;
  players: Record<string, PlayerGameState>;
  voteHistory: VoteRecord[];
  onTheBlock?: ExecutionBlock;
  bluffs?: string[];
  grimRevealed?: boolean;
  winner?: 'good' | 'evil';
  activeMyths?: string[];
  customWanderers?: Role[];
  editedBaseRoles?: Record<string, Role>;
  customRoleIds?: string[];
  roleAliases?: Record<string, string>;
  openGraveReveal?: OpenGraveReveal;
  nightMasks?: Record<string, { isDead: boolean; hasGhostVote: boolean }>;
  nightCompletedSteps?: Record<string, string>;
  customNightSteps?: CustomNightStep[];
  grimResetCount?: number;
}

export interface Nomination {
  gameSlot?: GameSlot;
  nominatorId: string;
  nomineeId: string;
  nominator: string;
  nominee: string;
  isExile?: boolean;
  isSecret?: boolean;
  votes: Record<string, boolean>;
  counted?: Record<string, boolean>;
  countedSeats?: number;
  voteCount: number;
  locked: boolean;
  active: boolean;
  threshold: number;
  tieThreshold?: number;
  voteStatus?: 'ready' | 'running' | 'paused' | 'locked';
  voteStepMs?: number;
  voteTotalMs?: number;
  voteElapsedMs?: number;
}

export interface VoteRecord {
  day: number;
  nominator: string;
  nominee: string;
  votes: number;
  voters: string[];
  isExile?: boolean;
  isSecret?: boolean;
}

export interface Spectator {
  id: string;
  name: string;
  connected: boolean;
  grimRequested?: boolean;
  grimApproved?: boolean;
  grimSeen?: boolean;
  spoiledChatOptIn?: boolean;
}

export interface SpectatorMessage {
  id: string;
  senderId: string;
  senderName: string;
  body: string;
  channel?: 'unspoiled' | 'spoiled';
  senderUnspoiled?: boolean;
  timestamp: number;
}

export interface RoomChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  body: string;
  timestamp: number;
}

export interface WhisperPulse {
  id: string;
  fromSeatId: string;
  toSeatId: string;
  scale: number;
  style?: string;
  timestamp: number;
}

export interface GrimRevealSeat {
  seat?: number;
  playerName: string;
  roleId?: string;
  isDead: boolean;
  hasGhostVote?: boolean;
  reminders?: ReminderToken[];
}

export type NoticePromptKind = 'pick_players' | 'pick_roles' | 'yes_no' | 'text';

export interface PlayerNoticeResponse {
  playerIds?: string[];
  roleIds?: string[];
  choice?: string;
  submittedAt: number;
}

export interface PlayerNotice {
  id: string;
  gameSlot?: GameSlot;
  targetId: string;
  targetName: string;
  sentById?: string;
  sentByName?: string;
  roleId?: string;
  night: number;
  kind: 'info' | 'grimoire' | 'prompt';
  title: string;
  message?: string;
  roleIds?: string[];
  playerIds?: string[];
  grimSeats?: GrimRevealSeat[];
  promptKind?: NoticePromptKind;
  promptCount?: number;
  response?: PlayerNoticeResponse;
  timestamp: number;
}

export type PointerStyle = 'clock_hand' | 'axe' | 'dagger';
export type PointerPreference = 'storyteller' | 'personal';
export type TokenArtStyle = 'engraved_svg' | 'woodcut' | 'painted';

export type TableThemeId =
  | 'parchment_wax'
  | 'brass_slate'
  | 'woodcut_soot'
  | 'velvet_silver';

export type WaxSealColorId =
  | 'crimson'
  | 'royal_purple'
  | 'emerald'
  | 'midnight_blue'
  | 'antique_gold'
  | 'obsidian';

export type SpeakingColorId =
  | 'amber'
  | 'crimson'
  | 'amethyst'
  | 'sapphire'
  | 'rose'
  | 'emerald';

export type NameplateThemeId =
  | 'none'
  | 'progress'
  | 'philadelphia'
  | 'rainbow'
  | 'trans'
  | 'nonbinary'
  | 'bi'
  | 'pan'
  | 'ace'
  | 'lesbian'
  | 'aromantic'
  | 'genderfluid'
  | 'intersex'
  | 'aboriginal'
  | 'juneteenth'
  | 'disability'
  | 'neurodiversity'
  | 'mentalhealth'
  | 'pollinators'
  | 'monarch'
  | 'oceans'
  | 'forest'
  | 'aurora'
  | 'wildflower'
  | 'darkskies'
  | 'hearth'
  | 'moonlit'
  | 'autumn';

export type NameplateStyleId = 'pod' | 'halo' | 'bar';

export interface StorytellerPing {
  id: string;
  senderId: string;
  senderName: string;
  timestamp: number;
}

export type VoiceProvider = 'livekit' | 'cloudflare';

export interface VoiceInvite {
  id: string;
  roomId: string;
  roomLabel: string;
  senderId: string;
  senderName: string;
  targetId: string;
  targetName: string;
  timestamp: number;
}

export interface VoiceJoinRequest {
  id: string;
  roomId: string;
  roomLabel: string;
  requesterId: string;
  requesterName: string;
  timestamp: number;
}

export interface SeatMoveRequest {
  id: string;
  requesterId: string;
  requesterName: string;
  fromSeat: number;
  fromSpectator?: boolean;
  targetSeatId: string;
  targetSeat: number;
  timestamp: number;
}

export interface CoStoryteller {
  id: string;
  name: string;
  pronouns?: string;
  avatarUrl?: string;
  speakingColor?: SpeakingColorId;
  nameplateTheme?: NameplateThemeId;
  nameplateStyle?: NameplateStyleId;
  supporterTier?: MembershipTier;
  connected?: boolean;
  handRaised?: boolean;
  isBrb?: boolean;
}

export interface TableLot {
  id: string;
  kind: 'coin' | 'die' | 'rps';
  sides?: number;
  result: number;
  outcome: string;
  label?: string;
  rollerName: string;
  timestamp: number;
}

export interface TableTimer {
  id: string;
  kind: 'dusk' | 'recess' | 'debate' | 'private';
  label?: string;
  durationMs: number;
  remainingMs: number;
  startedAt?: number;
  paused: boolean;
  isPrivate?: boolean;
  createdBy?: string;
}

export interface OpenGraveReveal {
  id: string;
  gameSlot?: GameSlot;
  playerId: string;
  playerName: string;
  roleId: string;
  dayNumber: number;
  timestamp: number;
}

export interface TableVisibility {
  showVoteHistory: boolean;
  showVoterNames: boolean;
  hideNightDeathsUntilDawn: boolean;
  showNightOrder: boolean;
  allowNightWhispers: boolean;
  blockSpoiledSeatClaim?: boolean;
  allowPlayerBluffs?: boolean;
  allowPlayerNotebook?: boolean;
}

export interface GameState {
  code: string;
  name: string;
  hostUserId: string;
  hostName: string;
  hostPronouns?: string;
  hostAvatarUrl?: string;
  hostSpeakingColor?: SpeakingColorId;
  hostNameplateTheme?: NameplateThemeId;
  hostNameplateStyle?: NameplateStyleId;
  hostSupporterTier?: MembershipTier;
  hostConnected?: boolean;
  hostVacant?: boolean;
  hostHandRaised?: boolean;
  hostIsBrb?: boolean;
  coHost?: CoStoryteller;
  coHosts?: CoStoryteller[];
  coHostInviteToken?: string;
  secretKnock?: string;
  secretKnockScope?: 'players' | 'all' | '';
  hasSecretKnock?: boolean;
  needsSecretKnockForSeat?: boolean;
  script: Script;
  phase: 'day' | 'night';
  dayNumber: number;
  players: Player[];
  spectators?: Spectator[];
  whispers?: WhisperMessage[];
  whisperPulses?: WhisperPulse[];
  spectatorChat?: SpectatorMessage[];
  notices?: PlayerNotice[];
  storytellerPings?: StorytellerPing[];
  voiceInvites?: VoiceInvite[];
  voicePresence?: Record<string, string>;
  voiceJoinRequests?: VoiceJoinRequest[];
  voiceProvider?: VoiceProvider;
  roomChat?: RoomChatMessage[];
  seatMoveRequests?: SeatMoveRequest[];
  rolesDealt?: boolean;
  seatApprovalRequired?: boolean;
  nomination?: Nomination;
  onTheBlock?: ExecutionBlock;
  voteHistory: VoteRecord[];
  bluffs?: string[];
  grimRevealed?: boolean;
  winner?: 'good' | 'evil';
  pointerStyle?: PointerStyle;
  voteStepMs?: number;
  activeMyths?: string[];
  customMyths?: Role[];
  customWanderers?: Role[];
  editedBaseRoles?: Record<string, Role>;
  customRoleIds?: string[];
  roleAliases?: Record<string, string>;
  lastLot?: TableLot;
  tableTimer?: TableTimer;
  whisperCurfewActive?: boolean;
  openGraveReveal?: OpenGraveReveal;
  townRecallAt?: number;
  nightMasks?: Record<string, { isDead: boolean; hasGhostVote: boolean }>;
  nightCompletedSteps?: Record<string, string>;
  customNightSteps?: CustomNightStep[];
  visibility?: TableVisibility;
  grimResetCount?: number;
  hearthShadowMode?: boolean;
  shadow?: ShadowGameState;
}

export type MembershipTier = 'none' | 'player_pro' | 'storyteller';
export type ViewAsMode = '' | 'guest' | 'free' | 'player_pro' | 'storyteller';

export interface UserSession {
  id: string;
  email?: string;
  displayName: string;
  pronouns?: string;
  pttKey?: string;
  nominationPointer?: PointerStyle;
  pointerPreference?: PointerPreference;
  tableTheme?: TableThemeId;
  tokenArtStyle?: TokenArtStyle;
  avatarUrl?: string;
  waxSealColor?: WaxSealColorId;
  speakingColor?: SpeakingColorId;
  nameplateTheme?: NameplateThemeId;
  nameplateStyle?: NameplateStyleId;
  tableVisibility?: TableVisibility;
  keybinds?: Partial<Record<string, string>>;
  roleAliases?: Record<string, string>;
  compactScriptDrawer?: boolean;
  role: 'guest' | 'player' | 'storyteller' | 'admin';
  planTier: 'free' | 'storyteller_pro';
  subscriptionStatus: string;
  isGuest: boolean;
  emailVerified: boolean;
  patreonLinked: boolean;
  patreonTier: MembershipTier;
  gratisTier: MembershipTier;
  effectiveTier: MembershipTier;
  canHost: boolean;
  hasPro: boolean;
  viewAs?: ViewAsMode;
}

export interface StatBucket {
  games: number;
  wins: number;
  losses: number;
  winRate: number;
}

export interface RoleStat {
  roleId: string;
  roleName: string;
  team: TeamType;
  alignment: 'good' | 'evil';
  games: number;
  wins: number;
  losses: number;
  winRate: number;
}

export type StatsTimeRange = 'today' | '7d' | '30d' | 'all';

export interface PersonalStats {
  unlocked: boolean;
  range?: StatsTimeRange;
  overall: StatBucket;
  alignment: {
    good: StatBucket;
    evil: StatBucket;
  };
  roles: RoleStat[];
}

export interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  role: 'player' | 'storyteller' | 'admin';
  planTier: 'free' | 'storyteller_pro';
  subscriptionStatus: string;
  emailVerified: boolean;
  patreonLinked: boolean;
  patreonTier: MembershipTier;
  gratisTier: MembershipTier;
  effectiveTier: MembershipTier;
  canHost: boolean;
  hasPro: boolean;
  scriptCount: number;
  createdAt: string;
}

export interface AdminLiveRoom {
  code: string;
  name: string;
  hostName: string;
  scriptName: string;
  phase: 'day' | 'night';
  dayNumber: number;
  connectedClients: number;
  seatedPlayers: number;
  connectedPlayers: number;
  storytellers: number;
  spectators: number;
  voiceParticipants: number;
  activeMyths?: string[];
}

export interface AdminLiveKitRoom {
  name: string;
  numParticipants: number;
  numPublishers: number;
  activeRecording: boolean;
  creationTime: number;
}

export interface AdminOverview {
  generatedAt: string;
  live: {
    activeRooms: number;
    loadedRooms: number;
    activeConnections: number;
    activePlayers: number;
    activeStorytellers: number;
    activeSpectators: number;
    rooms: AdminLiveRoom[];
  };
  users: {
    total: number;
    admins: number;
    verified: number;
    patreonLinked: number;
    supporters: number;
    newLast24h: number;
    newLast7d: number;
    newLast30d: number;
  };
  games: {
    totalCreated: number;
    createdLast24h: number;
    createdLast7d: number;
    completedRounds: number;
    statRecords: number;
    customScripts: number;
  };
  livekit: {
    configured: boolean;
    url?: string;
    reachable: boolean;
    error?: string;
    activeRooms: number;
    totalParticipants: number;
    totalPublishers: number;
    rooms: AdminLiveKitRoom[];
  };
  openRouter: {
    configured: boolean;
    model?: string;
    reachable: boolean;
    error?: string;
    label?: string;
    usage: number;
    usageDaily: number;
    usageWeekly: number;
    usageMonthly: number;
    limit?: number | null;
    limitRemaining?: number | null;
    totalCredits?: number | null;
    totalUsage?: number | null;
    isFreeTier: boolean;
  };
  runtime: {
    version: string;
    uptimeSeconds: number;
    goVersion: string;
    goroutines: number;
    memAllocMB: number;
    dbConnected: boolean;
    dbPool?: {
      totalConns: number;
      acquiredConns: number;
      idleConns: number;
      maxConns: number;
    };
    integrations: {
      patreon: boolean;
      resendEmail: boolean;
      livekit: boolean;
      openRouter: boolean;
      googleOAuth: boolean;
      discordOAuth: boolean;
      twitchOAuth: boolean;
      appleOAuth: boolean;
    };
  };
}
