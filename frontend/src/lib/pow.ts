export type ChallengeProof = {
  challengeId: string;
  nonce: string;
};

type ChallengeResponse = {
  challengeId?: unknown;
  difficulty?: unknown;
};

function solvePow(challengeId: string, difficulty: number): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof Worker === "undefined") {
      reject(new Error("Verificação indisponível."));
      return;
    }

    const worker = new Worker("/pow-worker.js");

    const finish = (action: () => void) => {
      worker.terminate();
      action();
    };

    worker.onmessage = (event: MessageEvent) => {
      const data = event.data as { nonce?: unknown };

      if (typeof data.nonce === "string") {
        finish(() => resolve(data.nonce as string));
      } else {
        finish(() => reject(new Error("Verificação inválida.")));
      }
    };

    worker.onerror = () => {
      finish(() => reject(new Error("Verificação indisponível.")));
    };

    worker.postMessage({ challengeId, difficulty });
  });
}

/**
 * Requests a proof-of-work challenge from the server and solves it in a Web
 * Worker. The difficulty always comes from the server.
 */
export async function solveChallengeProof(
  action: string,
): Promise<ChallengeProof> {
  let response: Response;

  try {
    response = await fetch("/api/auth/challenge", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({ action }),
      cache: "no-store",
    });
  } catch {
    throw new Error("Não foi possível conectar. Tente novamente.");
  }

  if (!response.ok) {
    throw new Error("Não foi possível iniciar a verificação.");
  }

  const data = (await response.json().catch(() => null)) as
    | ChallengeResponse
    | null;

  if (
    !data ||
    typeof data.challengeId !== "string" ||
    typeof data.difficulty !== "number" ||
    !Number.isInteger(data.difficulty) ||
    data.difficulty < 1 ||
    data.difficulty > 32
  ) {
    throw new Error("Verificação inválida.");
  }

  const nonce = await solvePow(data.challengeId, data.difficulty);

  return { challengeId: data.challengeId, nonce };
}
