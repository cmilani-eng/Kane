/**
 * Movie Animator — records a short line from the microphone for a character to say.
 * shortcut: clips live in memory until the page closes (and in a video saved from it), never
 * in storage or a link; store them once saved movies can be reopened.
 *
 * Called by: MovieAnimatorScene.ts
 */

/** Listens for `seconds`, then hands back the recording; null when there is no microphone or it was refused. */
export async function recordVoice(seconds: number): Promise<Blob | null> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    return null;
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    return null;
  }
  try {
    const recorder = new MediaRecorder(stream);
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    const done = new Promise<Blob | null>((resolve) => {
      recorder.onstop = () => resolve(chunks.length ? new Blob(chunks, { type: recorder.mimeType }) : null);
      recorder.onerror = () => resolve(null);
    });
    recorder.start();
    setTimeout(() => {
      if (recorder.state !== 'inactive') recorder.stop();
    }, seconds * 1000);
    return await done;
  } catch {
    return null;
  } finally {
    // The microphone is let go the moment the line is in.
    for (const track of stream.getTracks()) track.stop();
  }
}
