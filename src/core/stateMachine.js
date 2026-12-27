export const GAME_STATES = Object.freeze({
  LOADING: 'loading',
  TITLE: 'title',
  PLAYING: 'playing',
  PAUSED: 'paused',
  GAMEOVER: 'gameover',
});

export const DEFAULT_TRANSITIONS = Object.freeze({
  [GAME_STATES.LOADING]: Object.freeze([GAME_STATES.TITLE]),
  [GAME_STATES.TITLE]: Object.freeze([GAME_STATES.PLAYING]),
  [GAME_STATES.PLAYING]: Object.freeze([
    GAME_STATES.PAUSED,
    GAME_STATES.GAMEOVER,
    GAME_STATES.TITLE,
  ]),
  [GAME_STATES.PAUSED]: Object.freeze([
    GAME_STATES.PLAYING,
    GAME_STATES.TITLE,
    GAME_STATES.GAMEOVER,
  ]),
  [GAME_STATES.GAMEOVER]: Object.freeze([
    GAME_STATES.PLAYING,
    GAME_STATES.TITLE,
  ]),
});

/**
 * Validated finite state machine for high-level game lifecycle states.
 */
export class GameStateMachine {
  constructor(initialState = GAME_STATES.LOADING, transitions = DEFAULT_TRANSITIONS) {
    this.transitions = transitions;
    if (!Object.prototype.hasOwnProperty.call(this.transitions, initialState)) {
      throw new RangeError(`Unknown initial game state: "${initialState}"`);
    }

    this.current = initialState;
    this.previous = null;
    this.timeInState = 0;
    this._listeners = new Set();
  }

  getState() {
    return this.current;
  }

  is(state) {
    return this.current === state;
  }

  canTransition(nextState) {
    if (nextState === this.current) return false;
    const allowed = this.transitions[this.current];
    return Array.isArray(allowed) && allowed.includes(nextState);
  }

  transition(nextState, data = null) {
    if (!this.canTransition(nextState)) {
      return false;
    }

    const from = this.current;
    this.previous = from;
    this.current = nextState;
    this.timeInState = 0;

    const event = { from, to: nextState, data };
    for (const listener of this._listeners) {
      listener(event);
    }
    return true;
  }

  update(dt) {
    if (Number.isFinite(dt) && dt > 0) {
      this.timeInState += dt;
    }
  }

  onChange(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError('State change listener must be a function');
    }
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  reset(state = GAME_STATES.TITLE) {
    if (!Object.prototype.hasOwnProperty.call(this.transitions, state)) {
      throw new RangeError(`Unknown game state: "${state}"`);
    }
    const from = this.current;
    this.previous = from;
    this.current = state;
    this.timeInState = 0;

    if (from !== state) {
      const event = { from, to: state, data: { reset: true } };
      for (const listener of this._listeners) {
        listener(event);
      }
    }
  }

  dispose() {
    this._listeners.clear();
  }
}
