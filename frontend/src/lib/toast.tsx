import { toast, type ToastContentProps } from "react-toastify";

export function notifyError(message: string) {
  toast.error(message);
}

export function notifySuccess(message: string) {
  toast.success(message);
}

type ConfirmOptions = {
  confirmLabel?: string;
  cancelLabel?: string;
};

type ConfirmToastBodyProps = Pick<ToastContentProps, "closeToast"> & {
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onAnswer: (value: boolean) => void;
};

function ConfirmToastBody({
  message,
  confirmLabel,
  cancelLabel,
  onAnswer,
  closeToast,
}: ConfirmToastBodyProps) {
  return (
    <div className="flex flex-col gap-3 text-left">
      <p className="text-sm text-foreground">{message}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <button
          className="min-h-9 cursor-pointer rounded-full border border-border bg-background px-4 text-[0.58rem] uppercase tracking-[0.16em] text-foreground transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          type="button"
          onClick={() => {
            onAnswer(false);
            closeToast?.();
          }}
        >
          {cancelLabel}
        </button>
        <button
          className="min-h-9 cursor-pointer rounded-full border border-foreground bg-foreground px-4 text-[0.58rem] uppercase tracking-[0.16em] text-background transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          type="button"
          onClick={() => {
            onAnswer(true);
            closeToast?.();
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}

/**
 * Shows a confirmation inside the app toast container instead of the browser
 * confirm dialog. Resolves true only when the user presses the confirm button.
 */
export function notifyConfirm(
  message: string,
  options: ConfirmOptions = {},
): Promise<boolean> {
  return new Promise((resolve) => {
    let answered = false;

    const answer = (value: boolean) => {
      if (answered) return;
      answered = true;
      resolve(value);
    };

    toast(
      ({ closeToast }) => (
        <ConfirmToastBody
          message={message}
          confirmLabel={options.confirmLabel ?? "Confirmar"}
          cancelLabel={options.cancelLabel ?? "Cancelar"}
          onAnswer={answer}
          closeToast={closeToast}
        />
      ),
      {
        autoClose: false,
        closeOnClick: false,
        closeButton: false,
        draggable: false,
        onClose: () => answer(false),
      },
    );
  });
}
