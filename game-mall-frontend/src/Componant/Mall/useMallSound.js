import { useEffect, useRef, useState } from "react";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;
const SERVER_BASE_URL = import.meta.env.VITE_SERVER_BASE_URL;

/*
|--------------------------------------------------------------------------
| Sound of the mall and the stores (tracks come from /api/audio)
|--------------------------------------------------------------------------
| - A track shorter than GREETING_MAX_SECONDS is a spoken greeting. It plays
|   once, from its start: the mall's once per visit (again after a new login),
|   a store's once each time the customer walks in.
| - Longer tracks are music. They loop on the server's shared timeline, so
|   everybody hears the same moment (/api/audio/playback).
| Moving, clicking and typing never move a sound that is already playing.
*/
const GREETING_MAX_SECONDS = 30;
const SYNC_MS = 15000;
const RETRY_MS = 60000;
const SOUND_ON_KEY = "xcity_mall_sound"; // localStorage: "off" when the customer muted it
const GREETED_KEY = "xcity_mall_greeted"; // sessionStorage; AuthContext clears it on login

const isGreeting = (track) => Number(track?.duration) > 0 && Number(track.duration) < GREETING_MAX_SECONDS;

async function getData(path) {
    const response = await fetch(`${API_BASE_URL}${path}`, { headers: { Accept: "application/json" }, cache: "no-store" });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || `Audio API error: ${response.status}`);
    return result.data;
}

export default function useMallSound(storeId) {
    const audioRef = useRef(null);
    const [isMusicEnabled, setIsMusicEnabled] = useState(() => localStorage.getItem(SOUND_ON_KEY) !== "off");
    const enabledRef = useRef(isMusicEnabled);
    // starts what should be playing now if the browser (or mute) held it back
    const resumeRef = useRef(() => {});

    useEffect(() => {
        const audio = audioRef.current;
        if (!audio) return undefined;

        let cancelled = false;
        let busy = false;
        let nextSync = null;
        let current = null; // { track, greeting, position, at }

        const positionNow = () => Math.min(
            current.position + (performance.now() - current.at) / 1000,
            Math.max(0, Number(current.track.duration) - 0.1)
        );

        // a server without range support cannot seek; the song then just plays on
        const canSeek = () => audio.seekable.length > 0 && audio.seekable.end(audio.seekable.length - 1) >= positionNow();

        const resume = () => {
            // ended: it is over (onFinished comes next); play() would start it again
            if (cancelled || !current || !audio.paused || audio.ended) return;
            if (current.greeting && !enabledRef.current) return;
            if (!current.greeting && audio.readyState >= 1) audio.currentTime = positionNow();
            // refused until the first click or key press; that calls resume() again
            audio.play().catch(() => {});
        };

        // a key pressed while the file was loading has already started it from 0
        const onLoaded = () => {
            if (current && !current.greeting) audio.currentTime = positionNow();
            resume();
        };

        const load = (track, greeting, position) => {
            current = { track, greeting, position, at: performance.now() };
            audio.src = `${SERVER_BASE_URL}/${String(track.file_path).replace(/^\/+/, "")}`;
            audio.load();
        };

        const sync = async () => {
            if (cancelled || busy || current?.greeting) return;
            window.clearTimeout(nextSync);
            if (document.hidden && current) {
                // the song keeps playing; no need to ask the server for a hidden tab
                nextSync = window.setTimeout(sync, SYNC_MS);
                return;
            }
            busy = true;
            let wait = SYNC_MS;

            try {
                const started = performance.now();
                const { track, position, total_duration: total } = await getData(
                    storeId ? `/api/audio/playback?scope=store&store_id=${storeId}` : "/api/audio/playback?scope=mall"
                );
                if (cancelled) return;

                if (!track?.file_path || isGreeting(track)) {
                    // nothing to play, or the greeting's turn on the shared timeline: stay quiet
                    current = null;
                    audio.pause();
                    // with no music on the list, only look now and then whether some was added
                    wait = track && Number(total) > Number(track.duration)
                        ? Math.max(1, Number(track.duration) - Number(position)) * 1000
                        : RETRY_MS;
                } else {
                    const at = (Number(position) || 0) + (performance.now() - started) / 2000;
                    if (current?.track.track_id !== track.track_id) {
                        load(track, false, at);
                    } else {
                        current = { track, greeting: false, position: at, at: performance.now() };
                        // only after a stall or a sleep of the device
                        if (!audio.paused && Math.abs(audio.currentTime - at) > 1.5 && canSeek()) audio.currentTime = positionNow();
                        resume();
                    }
                }
            } catch (error) {
                if (!cancelled) console.error("Audio synchronization error:", error);
            } finally {
                busy = false;
                if (!cancelled) nextSync = window.setTimeout(sync, wait);
            }
        };

        const onPlaying = () => {
            if (current?.greeting && !storeId) sessionStorage.setItem(GREETED_KEY, "1");
        };
        const onFinished = () => {
            current = null;
            sync();
        };
        // a missing or broken file: try again later, not in a loop
        const onError = () => {
            current = null;
            window.clearTimeout(nextSync);
            nextSync = window.setTimeout(sync, RETRY_MS);
        };

        const start = async () => {
            if (storeId || !sessionStorage.getItem(GREETED_KEY)) {
                try {
                    const tracks = await getData(storeId ? `/api/audio/store?store_id=${storeId}` : "/api/audio/mall");
                    if (cancelled) return;
                    const greeting = tracks.find((track) => isGreeting(track) && Number(track.is_active) === 1);
                    if (greeting) {
                        load(greeting, true, 0);
                        return; // the music follows when it ends
                    }
                } catch (error) {
                    if (!cancelled) console.error("Audio greeting error:", error);
                }
            }
            sync();
        };

        resumeRef.current = resume;
        audio.addEventListener("loadedmetadata", onLoaded);
        audio.addEventListener("playing", onPlaying);
        audio.addEventListener("ended", onFinished);
        audio.addEventListener("error", onError);
        start();

        return () => {
            cancelled = true;
            resumeRef.current = () => {};
            window.clearTimeout(nextSync);
            audio.removeEventListener("playing", onPlaying);
            audio.removeEventListener("ended", onFinished);
            audio.removeEventListener("error", onError);
            audio.removeEventListener("loadedmetadata", onLoaded);
            audio.pause();
            audio.removeAttribute("src");
            audio.load();
        };
    }, [storeId]);

    useEffect(() => {
        enabledRef.current = isMusicEnabled;
        localStorage.setItem(SOUND_ON_KEY, isMusicEnabled ? "on" : "off");
        if (audioRef.current) audioRef.current.muted = !isMusicEnabled;
        if (isMusicEnabled) resumeRef.current();
    }, [isMusicEnabled]);

    // browsers block sound until the first click, tap or key press
    useEffect(() => {
        const resume = () => resumeRef.current();
        const events = ["pointerdown", "pointerup", "keydown", "touchend"];
        events.forEach((name) => window.addEventListener(name, resume));
        return () => events.forEach((name) => window.removeEventListener(name, resume));
    }, []);

    return { audioRef, isMusicEnabled, setIsMusicEnabled };
}
