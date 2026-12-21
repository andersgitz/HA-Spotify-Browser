import { LitElement, html, css } from "../../lit.js";
import { fireHaptic, playbackProgress, pickImage } from '../../utils.js';
import { PlayerStateController } from '../controllers/player-state-controller.js';
import { castIcon, speakerOutlineIcon, playPauseIcon, previousIcon, nextIcon, shuffleIcon } from '../common/icons.js';

/**
 * Mobile mini-player bar: album art, "title • artist", the active device line,
 * a device button, play/pause and a thin progress bar. Sits above the bottom
 * nav while the overlay is open on the mobile layout.
 *
 * Driven by the app: `playerController` (state + play/pause), `config` (the
 * player entity, for the progress fallback) and `active` — true while the
 * overlay is open and the mobile layout is in use. It subscribes itself to the
 * PlayerController, so a player-state change re-renders this bar and nothing
 * above it. Inactive, it renders nothing and runs no timer.
 *
 * Emits (bubbling, composed) what the user asked for; the app decides which
 * surface opens:
 *   `open-now-playing`  the bar was tapped
 *   `open-devices`      the device button or the device line was tapped
 * Play/pause goes straight to the PlayerController.
 */
export class SpotifyMiniPlayer extends LitElement {
    static get properties() {
        return {
            playerController: { type: Object },
            config: { type: Object },
            active: { type: Boolean },
        };
    }

    static get styles() {
        // The bar is positioned against the app's .browser-wrapper (the host
        // is display: contents, so it adds no box and no stacking context).
        // Rules are scoped to the mobile breakpoint exactly as they were in
        // shared-styles; the --spf-* variables are inherited from the app.
        return css`
            :host { display: contents; }

            button { font-family: inherit; }


            @media (min-width: 769px) {
                .desktop-player {
                    height: 100%; width: 100%; display: grid;
                    grid-template-columns: minmax(180px, 1fr) minmax(360px, 1.4fr) minmax(180px, 1fr);
                    align-items: center; gap: 20px; padding: 0 18px; box-sizing: border-box;
                    color: var(--spf-text-main); background: var(--spf-bg);
                }
                .desktop-track { display:flex; align-items:center; gap:12px; min-width:0; }
                .desktop-art { width:56px; height:56px; flex-shrink:0; border-radius:4px; background:var(--spf-bg-card-hover) center/cover no-repeat; }
                .desktop-meta { min-width:0; display:flex; flex-direction:column; gap:5px; }
                .desktop-title,.desktop-artist { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
                .desktop-title { font-size:14px; font-weight:700; }
                .desktop-artist { font-size:12px; color:var(--spf-text-sub); }
                .desktop-controls { display:flex; flex-direction:column; align-items:center; gap:8px; min-width:0; }
                .desktop-buttons { display:flex; align-items:center; justify-content:center; gap:22px; }
                .desktop-buttons button,.desktop-extra button { background:none; border:0; color:var(--spf-text-sub); cursor:pointer; padding:5px; display:flex; align-items:center; justify-content:center; }
                .desktop-buttons button:hover,.desktop-extra button:hover { color:var(--spf-text-main); }
                .desktop-buttons svg,.desktop-extra svg { width:18px; height:18px; fill:currentColor; }
                .desktop-buttons .main-play { width:38px; height:38px; border-radius:50%; background:var(--spf-text-main); color:var(--spf-bg); }
                .desktop-buttons .main-play svg { width:22px; height:22px; }
                .desktop-progress { width:100%; display:flex; align-items:center; gap:8px; color:var(--spf-text-sub); font-size:11px; }
                .desktop-progress-track { flex:1; height:4px; background:var(--spf-border); border-radius:4px; overflow:hidden; }
                .desktop-progress-fill { height:100%; background:var(--spf-text-main); width:0%; }
                .desktop-extra { display:flex; align-items:center; justify-content:flex-end; gap:12px; }
                .desktop-extra .volume { width:100px; height:4px; accent-color:var(--spf-text-main); }
                .desktop-empty { color:var(--spf-text-sub); font-size:13px; }
            }

            @media (max-width: 768px) {
                .mobile-mini-player {
                    position: absolute;
                    bottom: calc(60px + var(--spf-safe-bottom, 0px) + 8px);
                    left: 8px;
                    right: 8px;
                    height: 62px;
                    background: var(--spf-miniplayer-bg);
                    backdrop-filter: blur(12px);
                    -webkit-backdrop-filter: blur(12px);
                    border-radius: 8px;
                    border: 1px solid rgba(var(--spf-ink-rgb), 0.08);
                    box-shadow: 0 8px 24px rgba(var(--spf-shadow-rgb), 0.5);
                    display: flex;
                    align-items: center;
                    padding: 8px 8px 8px 10px;
                    z-index: 9999;
                    cursor: pointer;
                    box-sizing: border-box;
                    gap: 10px;
                    overflow: hidden;
                }
                .mini-player-art {
                    width: 44px;
                    height: 44px;
                    border-radius: 4px;
                    background-size: cover;
                    background-position: center;
                    background-color: var(--spf-skeleton-bg);
                    flex-shrink: 0;
                    box-shadow: 0 2px 8px rgba(var(--spf-shadow-rgb), 0.3);
                }
                .mini-player-info {
                    flex: 1;
                    min-width: 0;
                    display: flex;
                    flex-direction: column;
                    justify-content: center;
                    gap: 3px;
                }
                .mini-player-title {
                    font-size: var(--spf-text-base, 13.5px);
                    font-weight: 700;
                    color: var(--spf-text-main);
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    line-height: 1.2;
                }
                .mini-player-sep { color: var(--spf-text-sub); }
                .mini-player-artist-inline { color: var(--spf-text-sub); font-weight: 500; }
                .mini-player-device-line {
                    display: flex;
                    align-items: center;
                    gap: 5px;
                    cursor: pointer;
                    color: var(--spf-brand-text);
                    font-size: var(--spf-text-sm, 12px);
                    font-weight: 700;
                    line-height: 1.2;
                    min-width: 0;
                }
                .mini-player-device-line svg {
                    width: 14px; height: 14px; fill: currentColor; flex-shrink: 0;
                }
                .mini-player-device-line span {
                    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
                }
                .mini-player-device-btn {
                    background: transparent;
                    border: none;
                    color: var(--spf-text-main);
                    width: 38px;
                    height: 38px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                    padding: 0;
                    flex-shrink: 0;
                    border-radius: 50%;
                    transition: transform 0.1s ease, color 0.15s ease;
                }
                .mini-player-device-btn.connected { color: var(--spf-brand-text); }
                .mini-player-device-btn:active { transform: scale(0.9); }
                .mini-player-device-btn svg { width: 22px; height: 22px; }
                .mini-player-play-btn {
                    background: transparent;
                    border: none;
                    color: var(--spf-text-main);
                    width: 32px;
                    height: 32px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                    padding: 0;
                    flex-shrink: 0;
                    border-radius: 50%;
                    transition: transform 0.1s ease;
                }
                .mini-player-play-btn:active {
                    transform: scale(0.9);
                }
                .mini-player-play-btn svg {
                    width: 24px;
                    height: 24px;
                    fill: currentColor;
                }
                .mini-player-progress {
                    position: absolute;
                    bottom: 0;
                    left: 0;
                    right: 0;
                    height: 2px;
                    background: rgba(var(--spf-ink-rgb), 0.1);
                }
                .mini-player-progress-bar {
                    height: 100%;
                    background: var(--spf-brand);
                    width: 0%;
                    transition: width 0.5s linear;
                }
            }
        `;
    }

    constructor() {
        super();
        this.playerController = null;
        this.config = null;
        this.active = false;
        this._progressTimer = null;
        this._player = new PlayerStateController(this, { isActive: () => !!this.active });
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this._stopProgressTimer();
    }

    updated() {
        this._syncProgressTimer();
    }

    /* --- Progress (1 Hz, only while active and playing) --- */

    _syncProgressTimer() {
        const run = !!this.active && !!this._player.state?.isPlaying;
        if (run && !this._progressTimer) {
            this._progressTimer = setInterval(() => this._renderProgress(), 1000);
        } else if (!run) {
            this._stopProgressTimer();
        }
        // Every render that leaves the bar ticking shows the position right away.
        if (run) this._renderProgress();
    }

    _stopProgressTimer() {
        if (this._progressTimer) {
            clearInterval(this._progressTimer);
            this._progressTimer = null;
        }
    }

    _renderProgress() {
        const pc = this.playerController;
        const state = this._player.state;
        if (!this.active || !pc) return;
        // The entity driving playback: the Sonos speaker during local Sonos
        // playback (the SpotifyPlus entity sits idle then), else config.entity.
        const stateObj = pc.playbackStateObj() || pc.hass?.states?.[this.config?.entity];
        if (!stateObj) return;

        const progressBar = this.shadowRoot?.getElementById('mini-player-progress-bar')
            || this.shadowRoot?.getElementById('desktop-player-progress-fill');
        if (!progressBar) return;

        // Same computation as the sidebar and the full-screen view.
        const { position, duration } = playbackProgress(stateObj, state?.track);
        const percent = duration ? (position / duration) * 100 : 0;
        progressBar.style.width = `${percent}%`;
        const elapsed = this.shadowRoot?.getElementById('desktop-player-elapsed');
        const total = this.shadowRoot?.getElementById('desktop-player-total');
        const fmt = (n) => { const v = Math.max(0, Math.floor(n || 0)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
        if (elapsed) elapsed.textContent = fmt(position);
        if (total) total.textContent = fmt(duration);
    }

    /* --- User intent --- */

    _emit(name) {
        this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }));
    }

    _onBarClick(e) {
        if (e.target.closest('.mini-player-play-btn') || e.target.closest('.mini-player-device-btn')) return;
        this._emit('open-now-playing');
    }

    _onDeviceClick(e) {
        e.stopPropagation();
        fireHaptic('light');
        this._emit('open-devices');
    }

    _onPlayPause(e) {
        e.stopPropagation();
        fireHaptic('medium');
        this.playerController?.pause(); // pause() toggles play/pause
    }

    render() {
        const state = this._player.state;
        const track = state?.track;
        if (!this.active) return html``;
        if (!track && window.matchMedia('(min-width: 769px)').matches) {
            return html`<div class="desktop-player"><div class="desktop-empty">Intet afspilles lige nu</div></div>`;
        }
        if (!track) return html``;

        // Deliberately the full-size cover although the slot is small: the
        // full-screen now-playing view shows this same image, and having it
        // loaded here is what lets that view slide up with its art in place.
        const art = pickImage(track.album?.images);

        if (window.matchMedia('(min-width: 769px)').matches) {
            const stateObj = this.playerController?.playbackStateObj?.() || this.playerController?.hass?.states?.[this.config?.entity];
            const progress = playbackProgress(stateObj, track);
            const percent = progress.duration ? Math.min(100, (progress.position / progress.duration) * 100) : 0;
            const fmt = (n) => { const v = Math.max(0, Math.floor(n || 0)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
            return html`
                <div class="desktop-player">
                    <div class="desktop-track">
                        <div class="desktop-art" style="${art ? `background-image:url('${art}')` : ''}"></div>
                        <div class="desktop-meta">
                            <div class="desktop-title">${track.name || 'Ukendt nummer'}</div>
                            <div class="desktop-artist">${track.artists?.map(a => a.name).join(', ') || ''}</div>
                        </div>
                    </div>
                    <div class="desktop-controls">
                        <div class="desktop-buttons">
                            <button aria-label="Bland" @click=${() => this.playerController?.toggleShuffle?.()}>${shuffleIcon(true)}</button>
                            <button aria-label="Forrige" @click=${() => this.playerController?.skipPrev?.()}>${previousIcon(true)}</button>
                            <button class="main-play" aria-label="${state.isPlaying ? 'Pause' : 'Afspil'}" @click=${this._onPlayPause}>${playPauseIcon(state.isPlaying, true)}</button>
                            <button aria-label="Næste" @click=${() => this.playerController?.skipNext?.()}>${nextIcon(true)}</button>
                        </div>
                        <div class="desktop-progress"><span id="desktop-player-elapsed">${fmt(progress.position)}</span><div class="desktop-progress-track"><div id="desktop-player-progress-fill" class="desktop-progress-fill" style="width:${percent}%"></div></div><span id="desktop-player-total">${fmt(progress.duration)}</span></div>
                    </div>
                    <div class="desktop-extra">
                        <button aria-label="Afspilningskø" @click=${() => this._emit('open-queue')}>${castIcon}</button>
                        <button aria-label="Afspilningsenhed" @click=${this._onDeviceClick}>${speakerOutlineIcon}</button>
                    </div>
                </div>`;
        }

        return html`
            <div class="mobile-mini-player" @click=${this._onBarClick}>
                <div class="mini-player-art" style="${art ? `background-image: url('${art}')` : ''}"></div>
                <div class="mini-player-info">
                    <div class="mini-player-title">
                        ${track.name || 'Unknown Track'}
                        ${track.artists?.length ? html`<span class="mini-player-sep"> • </span><span class="mini-player-artist-inline">${track.artists.map(a => a.name).join(', ')}</span>` : ''}
                    </div>
                    ${state.activeDevice ? html`
                        <div class="mini-player-device-line" @click=${this._onDeviceClick}>
                            ${castIcon}
                            <span>${state.activeDevice}</span>
                        </div>
                    ` : ''}
                </div>
                <button class="mini-player-device-btn ${state.activeDevice ? 'connected' : ''}" @click=${this._onDeviceClick} aria-label="Connect to a device">
                    ${speakerOutlineIcon}
                </button>
                <button class="mini-player-play-btn" @click=${this._onPlayPause}>
                    ${playPauseIcon(state.isPlaying, true)}
                </button>
                <div class="mini-player-progress">
                    <div class="mini-player-progress-bar" id="mini-player-progress-bar"></div>
                </div>
            </div>
        `;
    }
}

customElements.define('spotify-mini-player', SpotifyMiniPlayer);
