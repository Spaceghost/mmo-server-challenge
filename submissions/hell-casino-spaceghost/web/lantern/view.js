// Keep GPU sorting and shader compilation off the thread that services the game socket and input.
function offscreen(canvas, gpu, initialPose, lost, place) {
  return new Promise((resolve, reject) => {
    const output = canvas.transferControlToOffscreen();
    const worker = new Worker(new URL("./worker.js", import.meta.url), {
      type: "module",
    });
    let ready = false,
      busy = false,
      latest;
    function dispose() {
      worker.terminate();
      canvas.remove();
    }
    function fail(error) {
      dispose();
      if (ready) lost();
      else reject(error);
    }
    function draw(...pose) {
      if (busy) {
        latest = pose;
        return;
      }
      busy = true;
      worker.postMessage({ pose });
    }
    worker.onerror = (event) =>
      fail(Error(event.message || "Renderer worker could not start"));
    worker.onmessage = ({ data }) => {
      if (data.backend) {
        ready = true;
        resolve({ canvas, backend: data.backend, draw, dispose });
      } else if (data.painted) {
        busy = false;
        if (latest) {
          const pose = latest;
          latest = null;
          draw(...pose);
        }
      } else {
        fail(Error(data.error || "Graphics context lost"));
      }
    };
    worker.postMessage({ canvas: output, gpu, pose: initialPose, place }, [output]);
  });
}

export async function openLantern(lost, place = "lantern") {
  const threaded =
    !!HTMLCanvasElement.prototype.transferControlToOffscreen &&
    typeof Worker !== "undefined";
  const initialPose = [
    0,
    place === "lantern" ? 3540 : -205,
    place === "lantern" ? 65 : 43,
    0,
    innerWidth,
    innerHeight,
    devicePixelRatio || 1,
  ];
  const nativeGPU = !!(
    navigator.gpu && (await navigator.gpu.requestAdapter().catch(() => null))
  );
  let failure;
  for (const inWorker of threaded ? [true, false] : [false]) {
    for (const gpu of nativeGPU ? [true, false] : [false]) {
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      canvas.className = "lantern-glass";
      try {
        if (inWorker) return await offscreen(canvas, gpu, initialPose, lost, place);
        const { landing } = await import("./paint.js");
        const view = await landing(canvas, gpu, lost, place);
        try {
          await view.prime(initialPose);
        } catch (error) {
          view.dispose();
          throw error;
        }
        return {
          canvas,
          ...view,
          dispose() {
            view.dispose();
            canvas.remove();
          },
        };
      } catch (error) {
        failure = error;
      }
    }
  }
  throw failure;
}
