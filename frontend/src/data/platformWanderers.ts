import type { Role } from '../types/game';

/**
 * Curated, 100% original GrimCircle Wanderer roles (late-joining drop-in roles).
 * Available at every table regardless of whether the loaded script includes Wanderers.
 * A Wanderer's role token is publicly revealed to the town, while their Good or Evil
 * alignment is secretly chosen by the Storyteller.
 */
export const PLATFORM_WANDERERS: Role[] = [
  {
    id: 'grim_wanderer_lantern_bearer',
    name: 'Lantern-Bearer',
    team: 'wanderer',
    ability:
      'Each night, choose a player: you learn whether they woke tonight to use an ability.',
    firstNight: 55,
    firstNightReminder:
      'Wake the Lantern-Bearer. They point to a player; tell them if that player woke tonight.',
    otherNight: 65,
    otherNightReminder:
      'Wake the Lantern-Bearer. They point to a player; tell them if that player woke tonight.',
    reminders: ['Watched'],
    setup: false,
    iconKey: 'lantern',
  },
  {
    id: 'grim_wanderer_bellringer',
    name: 'Bellringer',
    team: 'wanderer',
    ability:
      'Once per day before votes are tallied, publicly choose a player: their vote on the next nomination counts twice, or counts as zero (you secretly tell the Storyteller which).',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: ['Double Vote', 'Zero Vote'],
    setup: false,
    iconKey: 'bell',
  },
  {
    id: 'grim_wanderer_wayfarer',
    name: 'Wayfarer',
    team: 'wanderer',
    ability:
      'Each day, publicly choose one neighbor to travel alongside: tonight, the first time either of you would die in the night, you may be spared (once per game).',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: ['Companion', 'Spared'],
    setup: false,
    iconKey: 'compass',
  },
  {
    id: 'grim_wanderer_chronicle_keeper',
    name: 'Chronicle-Keeper',
    team: 'wanderer',
    ability:
      'Each night, choose two dead players: you learn whether they share an alignment.',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 68,
    otherNightReminder:
      'Wake the Chronicle-Keeper. They point to two dead players; tell them if both share an alignment.',
    reminders: ['Recorded'],
    setup: false,
    iconKey: 'book',
  },
  {
    id: 'grim_wanderer_peddler',
    name: 'Peddler',
    team: 'wanderer',
    ability:
      'Once per game during the day, publicly grant one dead player a fresh ghost vote token, or remove an unused ghost vote token from a dead player.',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: ['Bartered'],
    setup: false,
    iconKey: 'scales',
  },
  {
    id: 'grim_wanderer_herald',
    name: 'Herald',
    team: 'wanderer',
    ability:
      'Once per day, you may publicly grant one player an extra nomination today, or call for an immediate vote on the current nomination.',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: ['Extra Nom'],
    setup: false,
    iconKey: 'scroll',
  },
];
