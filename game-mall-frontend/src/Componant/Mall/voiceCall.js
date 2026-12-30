import api from "../../Api/axios";
import { API_ROOT } from "../../Api/serverBase";

/*
|--------------------------------------------------------------------------
| Voice between customers who stand close to each other (WebRTC, sound only)
|--------------------------------------------------------------------------
| The Android app speaks the same protocol (VoiceCall.kt): change both together.
| - POST /api/voice/position every second (poll: 1) sends my place and returns who
|   is near (microphone on, same floor and store) and the messages waiting for me.
| - The lower presence id offers, so two customers never offer at the same time.
| - Every message carries "conn", the id of one connection attempt; messages of an
|   older attempt are ignored.
|     OFFER / ANSWER  { conn, sdp }
|     ICE             { conn, candidates: [{ candidate, sdpMid, sdpMLineIndex }] }
|     ICE             { conn, restart: true }   answering side: it broke, offer again
|     ICE             { conn: "none", ask: true }   answering side: I have no call with you
| - Someone who is not near in two answers in a row is hung up.
|--------------------------------------------------------------------------
*/
const POLL_MS = 1000;
const FAST_POLL_MS = 350; // while a call is being set up
const FAST_POLL_LIMIT_MS = 8000;
const MAX_CALLS = 6;
const MISSED_POLLS = 2;
const CONNECT_LIMIT_MS = 15000;
const DISCONNECTED_LIMIT_MS = 5000;
const RETRY_MAX_MS = 30000;
const ICE_BATCH_MS = 100;
const ASK_MS = 3000;

const post = (path, body) => api.post(path, body, { timeout: 10000 }).then((r) => r.data?.data);

export default class VoiceCall {
    /**
     * getPlace(): the body of /api/voice/position without the presence id
     * onChange({ talkingTo, needsTap, offline })
     * onEnd(reason): the call stopped by itself: "signin" | "unavailable" | "microphone"
     */
    constructor({ stream, getPlace, onChange, onEnd }) {
        this.stream = stream;
        this.getPlace = getPlace;
        this.onChange = onChange;
        this.onEnd = onEnd;
        this.token = localStorage.getItem("gamemall_token");
        this.clientKey = newUuid();
        this.presenceId = null;
        this.calls = new Map(); // presence id -> call
        this.near = new Map(); // presence id -> { missed, since }
        this.retry = new Map(); // presence id -> { at, failures }
        this.early = new Map(); // conn -> candidates that came before the offer
        this.offline = false;
        this.stopped = false;
        this.timer = null;
        this.resumeSound = this.resumeSound.bind(this);
    }

    async start() {
        await this.loadIce();
        await this.enter();
        if (this.stopped) {
            this.leave();
            return;
        }
        this.stream.getAudioTracks().forEach((track) => {
            track.onended = () => this.end("microphone"); // unplugged, or permission taken back
        });
        window.addEventListener("pointerdown", this.resumeSound);
        window.addEventListener("keydown", this.resumeSound);
        this.poll();
    }

    /** Hangs up, switches the microphone off and tells the server. Safe to call twice. */
    stop() {
        this.stream.getTracks().forEach((track) => {
            track.onended = null;
            track.stop();
        });
        if (this.stopped) return;
        this.stopped = true;
        window.clearTimeout(this.timer);
        window.removeEventListener("pointerdown", this.resumeSound);
        window.removeEventListener("keydown", this.resumeSound);
        [...this.calls.keys()].forEach((id) => this.hangUp(id));
        this.leave();
    }

    end(reason) {
        if (this.stopped) return;
        this.stop();
        this.onEnd(reason);
    }

    async loadIce() {
        const { data } = await api.get("/api/voice/ice", { timeout: 10000 });
        this.ice = data.data;
        this.iceUntil = Date.now() + (this.ice.ttl * 1000) / 2; // a new password well before the old one ends
    }

    async enter() {
        const data = await post("/api/voice/start", { client_key: this.clientKey, ...this.getPlace() });
        if (!data?.presence_id) throw new Error("no presence id");
        this.presenceId = Number(data.presence_id);
    }

    leave() {
        if (!this.presenceId) return;
        // keepalive: also reaches the server when the page is being closed
        fetch(`${API_ROOT}/api/voice/stop`, {
            method: "POST",
            keepalive: true,
            headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${this.token}` },
            body: JSON.stringify({ presence_id: this.presenceId }),
        }).catch(() => {});
        this.presenceId = null;
    }

    async poll() {
        try {
            const answer = await post("/api/voice/position", { presence_id: this.presenceId, poll: 1, ...this.getPlace() });
            if (this.stopped) return;

            if (!answer.updated) {
                // the server dropped us (the phone slept, or no network for 8 seconds): enter again
                [...this.calls.keys()].forEach((id) => this.hangUp(id));
                this.near.clear();
                this.retry.clear();
                await this.enter();
                if (this.stopped) {
                    this.leave();
                    return;
                }
            } else {
                if (Date.now() > this.iceUntil) await this.loadIce();
                this.updateNear(answer.customers || []);
                for (const signal of answer.signals || []) {
                    if (this.stopped) return;
                    await this.onSignal(signal).catch((e) => console.warn("Voice signal:", e?.message || e));
                }
                this.checkCalls();
                this.callNear();
            }
            this.offline = false;
        } catch (error) {
            if (this.stopped) return;
            const status = error?.response?.status;
            if (status === 401 || status === 403) return this.end("signin");
            if (status === 503) return this.end("unavailable");
            this.offline = true; // calls that are already connected go on; ask again
        } finally {
            if (!this.stopped) {
                this.changed();
                this.timer = window.setTimeout(() => this.poll(), this.settingUp() ? FAST_POLL_MS : POLL_MS);
            }
        }
    }

    settingUp() {
        const now = Date.now();
        for (const [id, near] of this.near) {
            const call = this.calls.get(id);
            if (call ? !call.connected && now - call.startedAt < FAST_POLL_LIMIT_MS : now - near.since < FAST_POLL_LIMIT_MS) return true;
        }
        return false;
    }

    changed() {
        if (this.stopped) return;
        const calls = [...this.calls.values()];
        this.onChange({
            talkingTo: calls.filter((call) => call.connected).length,
            needsTap: calls.some((call) => call.blocked),
            offline: this.offline,
        });
    }

    updateNear(customers) {
        const here = this.getPlace();
        const seen = new Map(customers.map((c) => [
            Number(c.presence_id),
            Math.hypot(Number(c.pos_x) - here.pos_x, Number(c.pos_z) - here.pos_z),
        ]));

        for (const [id, distance] of seen) {
            const near = this.near.get(id);
            this.near.set(id, { missed: 0, distance, since: near?.since ?? Date.now(), asked: near?.asked ?? Date.now() });
        }
        for (const [id, near] of this.near) {
            if (seen.has(id)) continue;
            near.missed += 1;
            if (near.missed >= MISSED_POLLS) {
                this.near.delete(id);
                this.retry.delete(id);
                this.hangUp(id);
            }
        }
    }

    // offers to those who are near, the closest first
    callNear() {
        const now = Date.now();
        [...this.near]
            .filter(([id, near]) => near.missed === 0 && this.presenceId < id && !this.calls.has(id) && (this.retry.get(id)?.at || 0) <= now)
            .sort((a, b) => a[1].distance - b[1].distance)
            .slice(0, Math.max(0, MAX_CALLS - this.calls.size))
            .forEach(([id]) => this.offer(id));

        // I answer, but no offer comes: the other side may still hold a call that I closed,
        // when one of us stepped away and came straight back
        for (const [id, near] of this.near) {
            if (this.presenceId < id || near.missed || this.calls.has(id) || this.calls.size >= MAX_CALLS || now - near.asked < ASK_MS) continue;
            near.asked = now;
            this.sendTo(id, "ICE", { conn: "none", ask: true }).catch(() => {});
        }
    }

    // gives up on calls that do not connect or that broke
    checkCalls() {
        const now = Date.now();
        for (const [id, call] of this.calls) {
            const late = !call.connected && now - call.startedAt > CONNECT_LIMIT_MS;
            const lost = call.disconnectedAt && now - call.disconnectedAt > DISCONNECTED_LIMIT_MS;
            if (late || lost) this.broke(id, call);
        }
    }

    async offer(id) {
        const call = this.open(id, newUuid());
        try {
            await call.pc.setLocalDescription(await call.pc.createOffer());
            this.send(call, "OFFER", { conn: call.conn, sdp: call.pc.localDescription.sdp });
            call.described = true;
        } catch (error) {
            console.warn("Voice offer:", error?.message || error);
            this.broke(id, call);
        }
    }

    async onSignal({ sender_presence_id, signal_type: type, signal_data: data }) {
        const id = Number(sender_presence_id);
        const conn = data?.conn;
        if (!conn) return;
        let call = this.calls.get(id);

        if (data.ask) {
            if (call && this.presenceId < id && Date.now() - call.startedAt > ASK_MS) this.broke(id, call);
            return;
        }

        if (type === "OFFER") {
            if (this.presenceId < id || call?.conn === conn) return;
            if (call) this.hangUp(id);
            if (this.calls.size >= MAX_CALLS) return; // the other side tries again later
            call = this.open(id, conn);
            try {
                await call.pc.setRemoteDescription({ type: "offer", sdp: data.sdp });
                await this.addCandidates(call, this.early.get(conn) || []);
                this.early.clear();
                await call.pc.setLocalDescription(await call.pc.createAnswer());
                this.send(call, "ANSWER", { conn, sdp: call.pc.localDescription.sdp });
                call.described = true;
            } catch (error) {
                this.broke(id, call);
                throw error;
            }
            return;
        }

        if (type === "ICE" && call?.conn !== conn) {
            // before its offer: keep it for a moment
            if (data.candidates && this.presenceId > id && this.early.size < 20) {
                this.early.set(conn, [...(this.early.get(conn) || []), ...data.candidates].slice(0, 50));
            }
            return;
        }
        if (call?.conn !== conn) return;

        if (type === "ANSWER") {
            if (call.pc.signalingState !== "have-local-offer") return;
            await call.pc.setRemoteDescription({ type: "answer", sdp: data.sdp });
            await this.addCandidates(call, call.waiting.splice(0));
        } else if (data.restart) {
            if (this.presenceId < id) this.broke(id, call);
        } else if (call.pc.remoteDescription) {
            await this.addCandidates(call, data.candidates || []);
        } else {
            call.waiting.push(...(data.candidates || []));
        }
    }

    async addCandidates(call, candidates) {
        for (const candidate of candidates) {
            // one bad candidate must not stop the others
            await call.pc.addIceCandidate(candidate).catch((e) => console.warn("Voice candidate:", e?.message || e));
        }
    }

    open(id, conn) {
        const pc = new RTCPeerConnection({
            iceServers: this.ice.ice_servers,
            iceTransportPolicy: this.ice.relay_only ? "relay" : "all",
            bundlePolicy: "max-bundle",
        });
        const audio = new Audio();
        audio.autoplay = true;
        const call = {
            id, conn, pc, audio,
            startedAt: Date.now(),
            connected: false,
            disconnectedAt: 0,
            blocked: false,
            waiting: [], // their candidates, before their answer
            mine: [], // my candidates, sent together
            sending: Promise.resolve(),
        };
        this.calls.set(id, call);
        this.stream.getAudioTracks().forEach((track) => pc.addTrack(track, this.stream));

        pc.ontrack = (event) => {
            audio.srcObject = event.streams[0] || new MediaStream([event.track]);
            this.play(call);
        };
        pc.onicecandidate = ({ candidate }) => {
            if (!candidate?.candidate) return;
            const { sdpMid, sdpMLineIndex } = candidate;
            call.mine.push({
                // some browsers name the real address next to the relay's
                candidate: this.ice.relay_only ? candidate.candidate.replace(/raddr \S+ rport \d+/, "raddr 0.0.0.0 rport 0") : candidate.candidate,
                sdpMid,
                sdpMLineIndex,
            });
            call.iceTimer ??= window.setTimeout(() => {
                call.iceTimer = null;
                this.send(call, "ICE", { conn, candidates: call.mine.splice(0) });
            }, ICE_BATCH_MS);
        };
        pc.onconnectionstatechange = () => {
            if (this.calls.get(id) !== call) return;
            const state = pc.connectionState;
            if (state === "connected") {
                if (call.broken) return;
                call.connected = true;
                call.disconnectedAt = 0;
                this.retry.delete(id);
            } else if (state === "disconnected") {
                call.disconnectedAt = Date.now(); // often comes back by itself
            } else if (state === "failed") {
                this.broke(id, call);
            }
            this.changed();
        };
        return call;
    }

    sendTo(id, type, data) {
        return post("/api/voice/signal/send", {
            sender_presence_id: this.presenceId,
            receiver_presence_id: id,
            signal_type: type,
            signal_data: data,
        });
    }

    // the messages of one call arrive in the order they were sent
    send(call, type, data) {
        call.sending = call.sending.then(async () => {
            if (this.calls.get(call.id) !== call) return;
            try {
                await this.sendTo(call.id, type, data);
            } catch (error) {
                // 403/404: one of us just walked away. Without its offer or answer a call never connects.
                if (type !== "ICE" && this.calls.get(call.id) === call) this.broke(call.id, call, false);
                else console.warn("Voice send:", error?.response?.data?.message || error.message);
            }
        });
    }

    // hang up and try again a little later; the answering side asks for a new offer
    broke(id, call, tell = true) {
        if (this.calls.get(id) !== call || call.broken) return;
        call.broken = true;
        call.connected = false;
        if (tell && this.presenceId > id) this.send(call, "ICE", { conn: call.conn, restart: true });
        const failures = (this.retry.get(id)?.failures || 0) + 1;
        this.retry.set(id, { failures, at: Date.now() + Math.min(RETRY_MAX_MS, 1000 * 2 ** (failures - 1)) });
        // after the restart message, which is only sent for a call that is still open
        call.sending.then(() => {
            if (this.calls.get(id) === call) this.hangUp(id);
        });
    }

    hangUp(id) {
        const call = this.calls.get(id);
        if (!call) return;
        this.calls.delete(id);
        window.clearTimeout(call.iceTimer);
        call.pc.ontrack = call.pc.onicecandidate = call.pc.onconnectionstatechange = null;
        call.pc.close();
        call.audio.pause();
        call.audio.srcObject = null;
        this.changed();
    }

    // browsers may hold sound back until the next tap
    async play(call) {
        try {
            await call.audio.play();
            call.blocked = false;
        } catch (error) {
            if (error?.name === "NotAllowedError") call.blocked = true;
        }
        this.changed();
    }

    resumeSound() {
        for (const call of this.calls.values()) {
            if (call.audio.srcObject && call.audio.paused) this.play(call);
        }
    }
}

// crypto.randomUUID is missing on plain http pages and in older browsers
function newUuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const hex = [...b].map((n) => n.toString(16).padStart(2, "0")).join("");
    return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
