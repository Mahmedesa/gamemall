/*
|--------------------------------------------------------------------------
| Background music for the avatar screen (/avatar)  —  TEAMMATE: ADD MUSIC HERE
|--------------------------------------------------------------------------
| Shown once on Pages/AvatarPage.jsx, behind the avatar editor; it stays
| mounted while the screen is open and unmounts when the customer leaves it.
|
| Ideas, same as the mall music in Pages/Mall.jsx (isMusicEnabled):
|   - put the file in public/audio/ (served from /audio/<file>.mp3)
|   - start it after the first click/tap (browsers block autoplay with sound)
|   - pause it in the cleanup of a useEffect, and offer a mute button
|--------------------------------------------------------------------------
*/

export default function AvatarScreenMusic() {
    return null;
}
