type Listener = () => void;

const listeners = new Set<Listener>();

let count = 0;

export function getBagCount() {
  return count;
}

export function subscribeBag(listener: Listener) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function addToBag() {
  count += 1;
  listeners.forEach((listener) => listener());
}

export function getBagTarget() {
  const targets = Array.from(
    document.querySelectorAll<HTMLElement>("[data-bag-target]"),
  );

  return targets.find((target) => target.getBoundingClientRect().width > 0) ?? null;
}
