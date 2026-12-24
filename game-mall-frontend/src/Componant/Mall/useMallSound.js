import { useEffect, useRef, useState } from "react";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;
const SERVER_BASE_URL = import.meta.env.VITE_SERVER_BASE_URL;

/*
|--------------------------------------------------------------------------
| Sound of the mall and the stores: a playlist that never stops
|--------------------------------------------------------------------------
| - All active tracks play one after another in the order of /api/audio
|   (sort_order), then again from the first one. One track alone repeats.
| - A store with its own tracks plays them while the customer is inside; the
|   mall's playlist then goes on from where it was. In a store without tracks
|   the mall's playlist simply keeps playing.
| - Moving, clicking and typing never restart or move a sound.
| - Tracks that are added or removed are picked up while the page is open.
| The app follows the same rules (Unity: Player/MallMusic.cs).
*/
const REFRESH_MS = 60000; // how old a playlist may get before it is asked for again
const RETRY_MS = 15000;
const SOUND_ON_KEY = "xcity_mall_sound"; // localStorage: "off" when the customer muted it
const MALL = 0;

async function getPlaylist(place) {
    const path = place === MALL ? "/api/audio/mall" : `/api/audio/store?store_id=${place}`;
    const response = await fetch(`${API_BASE_URL}${path}`, { headers: { Accept: "application/json" }, cache: "no-store" });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || `Audio API error: ${response.status}`);
    return (result.data ?? []).filter((track) => track.file_path && Number(track.is_active) === 1);
}

function createPlaylistPlayer(audio, isOn) {
    const lists = new Map(); // place -> { tracks, at }
    let wanted = MALL; // where the customer is
    let place = MALL; // whose playlist is playing (the mall's in a store without tracks)
    let track = null;
    let startAt = 0;
    let mallSpot = null; // where the mall's playlist was left on entering a store
    let failures = 0;
    let retry = null;
    let stopped = false;

    const fetchList = async (id) => {
        const tracks = await getPlaylist(id);
        lists.set(id, { tracks, at: performance.now() });
        return tracks;
    };

    // refused by the browser until the first click or key press; that calls resume()
    const play = () => {
        if (isOn()) audio.play().catch(() => {});
    };

    const load = (next, at = 0) => {
        track = next;
        startAt = at;
        audio.src = `${SERVER_BASE_URL}/${String(next.file_path).replace(/^\/+/, "")}`;
        audio.load();
        play();
    };

    const later = (action) => {
        window.clearTimeout(retry);
        retry = window.setTimeout(action, RETRY_MS);
    };

    const playNext = () => {
        const tracks = lists.get(place)?.tracks ?? [];
        if (tracks.length === 0) {
            track = null;
            later(() => goTo(wanted));
            return;
        }
        const index = tracks.findIndex((item) => item.track_id === track?.track_id);
        const next = tracks[(index + 1) % tracks.length];
        if (track && next.file_path === track.file_path && !audio.error) {
            track = next;
            audio.currentTime = 0;
            play();
        } else {
            load(next);
        }
    };

    async function goTo(id) {
        wanted = id;
        window.clearTimeout(retry);
        let from = id;
        let tracks = [];

        if (id !== MALL) {
            try {
                tracks = await fetchList(id);
            } catch (error) {
                console.error("Store playlist error:", error);
            }
            if (stopped || wanted !== id) return;
        }
        if (tracks.length === 0) {
            from = MALL;
            try {
                tracks = lists.get(MALL)?.tracks ?? [];
                if (tracks.length === 0) tracks = await fetchList(MALL);
            } catch (error) {
                console.error("Mall playlist error:", error);
            }
            if (stopped || wanted !== id) return;
        }

        if (from === place && track) return; // already playing: leave it alone

        if (place === MALL && track) {
            mallSpot = { id: track.track_id, at: audio.readyState >= 1 ? audio.currentTime : startAt };
        }
        place = from;
        track = null;
        failures = 0;
        audio.pause();

        const left = place === MALL && mallSpot && tracks.find((item) => item.track_id === mallSpot.id);
        if (left) load(left, mallSpot.at);
        else playNext();
    }

    const onLoaded = () => {
        if (startAt > 0) audio.currentTime = startAt;
        startAt = 0;
    };
    const onPlaying = () => {
        failures = 0;
    };
    const onEnded = () => {
        playNext();
        const list = lists.get(place);
        if (list && performance.now() - list.at > REFRESH_MS) {
            fetchList(place).catch((error) => console.error("Playlist refresh error:", error));
        }
    };
    // a missing or broken file is skipped; when none works, wait before trying again
    const onError = () => {
        failures += 1;
        if (failures < (lists.get(place)?.tracks.length ?? 0)) playNext();
        else later(() => {
            failures = 0;
            playNext();
        });
    };

    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("playing", onPlaying);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);

    return {
        goTo,
        // goes on from the same moment; does nothing while the sound is playing
        resume: () => {
            if (track && audio.paused && !audio.ended && !audio.error) play();
        },
        pause: () => audio.pause(),
        stop: () => {
            stopped = true;
            window.clearTimeout(retry);
            audio.removeEventListener("loadedmetadata", onLoaded);
            audio.removeEventListener("playing", onPlaying);
            audio.removeEventListener("ended", onEnded);
            audio.removeEventListener("error", onError);
            audio.pause();
            audio.removeAttribute("src");
            audio.load();
        },
    };
}

export default function useMallSound(storeId) {
    const audioRef = useRef(null);
    const playerRef = useRef(null);
    const [isMusicEnabled, setIsMusicEnabled] = useState(() => localStorage.getItem(SOUND_ON_KEY) !== "off");
    const enabledRef = useRef(isMusicEnabled);

    useEffect(() => {
        if (!audioRef.current) return undefined;
        const player = createPlaylistPlayer(audioRef.current, () => enabledRef.current);
        playerRef.current = player;
        return () => {
            playerRef.current = null;
            player.stop();
        };
    }, []);

    useEffect(() => {
        playerRef.current?.goTo(storeId || MALL);
    }, [storeId]);

    useEffect(() => {
        enabledRef.current = isMusicEnabled;
        localStorage.setItem(SOUND_ON_KEY, isMusicEnabled ? "on" : "off");
        if (isMusicEnabled) playerRef.current?.resume();
        else playerRef.current?.pause();
    }, [isMusicEnabled]);

    // browsers block sound until the first click, tap or key press
    useEffect(() => {
        const resume = () => playerRef.current?.resume();
        const events = ["pointerdown", "pointerup", "keydown", "touchend"];
        events.forEach((name) => window.addEventListener(name, resume));
        return () => events.forEach((name) => window.removeEventListener(name, resume));
    }, []);

    return { audioRef, isMusicEnabled, setIsMusicEnabled };
}
