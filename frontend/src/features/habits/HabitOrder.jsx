import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";
import { Button, Dialog, useToast } from "../../components/ui";
import { categoryColour } from "./habitLook";
import { saveHabitOrder } from "./habitService";

/** Moves one id up or down a list (Step 57). */
export function moveId(ids, id, by) {
  const from = ids.indexOf(id);
  const to = Math.max(0, Math.min(ids.length - 1, from + by));
  if (from < 0 || from === to) return ids;
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

/**
 * Drag to rearrange (Step 57). Rows carry data-order-id inside an element with
 * data-order-group={group}; the handle gets handleProps(id). While dragging,
 * onMove gets the new order straight away; onDrop gets it when the finger
 * lifts. A tap on the handle (no drag) calls onTap. Arrow keys on the handle
 * move the habit one place.
 */
export function useDragOrder({ group, ids, onMove, onDrop, onTap }) {
  const drag = useRef(null);
  const dragged = useRef(false); // A drag just ended: the click after it isn't a tap.
  const latest = useRef(ids);
  latest.current = ids;
  const [draggingId, setDraggingId] = useState(null);

  function rows() {
    return [...document.querySelectorAll(`[data-order-group="${group}"] [data-order-id]`)];
  }

  function onPointerDown(event, id) {
    if (event.button !== undefined && event.button !== 0) return;
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // Not every pointer can be captured; dragging still works without it.
    }
    drag.current = { id, startY: event.clientY, moved: false, order: latest.current };
  }

  function onPointerMove(event) {
    const state = drag.current;
    if (!state) return;
    if (!state.moved && Math.abs(event.clientY - state.startY) < 5) return;
    if (!state.moved) {
      state.moved = true;
      setDraggingId(state.id);
    }
    event.preventDefault();
    // The row under the finger takes the dragged habit's place.
    const over = rows().find((row) => {
      const box = row.getBoundingClientRect();
      return event.clientY >= box.top && event.clientY <= box.bottom;
    });
    const target = over?.dataset.orderId;
    if (!target || target === state.id) return;
    const from = state.order.indexOf(state.id);
    const to = state.order.indexOf(target);
    if (from < 0 || to < 0) return;
    state.order = moveId(state.order, state.id, to - from);
    onMove(state.order);
  }

  function onPointerUp() {
    const state = drag.current;
    drag.current = null;
    setDraggingId(null);
    if (!state || !state.moved) return;
    dragged.current = true;
    onDrop(state.order);
  }

  // A tap (or Enter) is a click; phones don't always send pointerup for one.
  function onClick(id) {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    onTap?.(id);
  }

  function onKeyDown(event, id) {
    const by = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    if (!by) return;
    event.preventDefault();
    const next = moveId(latest.current, id, by);
    if (next === latest.current) return;
    onMove(next);
    onDrop(next);
  }

  return {
    draggingId,
    handleProps: (id) => ({
      onPointerDown: (event) => onPointerDown(event, id),
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerUp,
      onKeyDown: (event) => onKeyDown(event, id),
      onClick: () => onClick(id),
    }),
  };
}

/** The ⋮⋮ grip. touch-action: none stops the page scrolling while dragging. */
export function DragHandle({ title, className = "", ...props }) {
  return (
    <button
      type="button"
      aria-label={`Move ${title}. Drag, use the arrow keys, or tap for more`}
      className={`flex flex-none cursor-grab touch-none select-none items-center justify-center rounded-md text-[#B9AFA5] hover:bg-hover hover:text-navy active:cursor-grabbing ${className}`}
      {...props}
    >
      <GripVertical size={16} strokeWidth={2} aria-hidden="true" />
    </button>
  );
}

/** A list with up and down arrows, for when dragging is fiddly (phones). */
export function RearrangeDialog({ open, onClose, habits, onSaved }) {
  const toast = useToast();
  const [order, setOrder] = useState([]);
  const [saving, setSaving] = useState(false);
  const byId = Object.fromEntries(habits.map((h) => [h.id, h]));

  useEffect(() => {
    if (open) setOrder(habits.map((h) => h.id));
    // Only when it opens: the list can change behind it while saving.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const { draggingId, handleProps } = useDragOrder({ group: "rearrange", ids: order, onMove: setOrder, onDrop: setOrder });

  async function save() {
    setSaving(true);
    try {
      await saveHabitOrder(order);
      onSaved?.(order);
      onClose();
    } catch (err) {
      toast.show(err.message || "That didn't save. Please try again.", { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Rearrange habits"
      description="Drag a habit, or use the arrows. This order shows on Today and on your Habits page."
      size="sm"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save order"}
          </Button>
        </>
      }
    >
      <ol data-order-group="rearrange" className="m-0 flex list-none flex-col gap-2 p-0">
        {order.map((id, index) => {
          const habit = byId[id];
          if (!habit) return null;
          return (
            <li
              key={id}
              data-order-id={id}
              className={`flex items-center gap-2 rounded-xl border bg-white py-1.5 pl-1 pr-1.5 ${draggingId === id ? "border-coral shadow-md" : "border-edge"}`}
            >
              <DragHandle title={habit.title} className="h-10 w-8" {...handleProps(id)} />
              <span className="h-2 w-2 flex-none rounded-full" style={{ background: categoryColour(habit.category) }} aria-hidden="true" />
              <span className="min-w-0 flex-1 break-words text-[15px] font-medium text-navy">{habit.title}</span>
              <button
                type="button"
                aria-label={`Move ${habit.title} up`}
                disabled={index === 0}
                onClick={() => setOrder((ids) => moveId(ids, id, -1))}
                className="flex h-10 w-10 items-center justify-center rounded-full text-navy hover:bg-hover disabled:opacity-30"
              >
                <ChevronUp size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={`Move ${habit.title} down`}
                disabled={index === order.length - 1}
                onClick={() => setOrder((ids) => moveId(ids, id, 1))}
                className="flex h-10 w-10 items-center justify-center rounded-full text-navy hover:bg-hover disabled:opacity-30"
              >
                <ChevronDown size={18} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ol>
    </Dialog>
  );
}
