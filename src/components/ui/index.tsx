import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Circle,
  AlertCircle,
  Inbox,
  X,
  BookOpen,
  Code2,
  ClipboardList,
} from "lucide-react";
import type { Topic } from "../../types";
import clsx from "clsx";
import { preferredTimezone } from "../../lib/preferences";
import { LoadingVisual } from "../LoadingVisual";

export function Button({
  children,
  variant = "primary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
}) {
  return (
    <button
      {...props}
      className={clsx("button", `button-${variant}`, className)}
    >
      {children}
    </button>
  );
}
export function LinkButton({
  to,
  children,
  variant = "primary",
}: {
  to: string;
  children: ReactNode;
  variant?: "primary" | "secondary" | "ghost";
}) {
  return (
    <Link className={`button button-${variant}`} to={to}>
      {children}
    </Link>
  );
}
export function Card({
  children,
  className,
  ...props
}: ComponentPropsWithoutRef<"section">) {
  return <section className={clsx("card", className)} {...props}>{children}</section>;
}
export function StatusBadge({
  status,
  tone,
}: {
  status: string;
  tone?: "success" | "pending" | "error" | "neutral";
}) {
  const kind =
    tone ??
    (/complete|published|passed|live|read$/i.test(status) &&
    !/unread|unpublished/i.test(status)
      ? "success"
      : /failed|archived|error/i.test(status)
        ? "error"
        : /progress|draft|due|assisted/i.test(status)
          ? "pending"
          : "neutral");
  const Icon =
    kind === "success"
      ? CheckCircle2
      : kind === "pending"
        ? Clock
        : kind === "error"
          ? AlertCircle
          : Circle;
  return (
    <span className={`badge badge-${kind}`}>
      <Icon size={14} />
      {status}
    </span>
  );
}
export function ProgressStrip({
  value,
  total,
  label,
}: {
  value: number;
  total: number;
  label?: string;
}) {
  return (
    <div className="progress-strip">
      <div className="progress-caption">
        <span>{label}</span>
        <span>
          {value} / {total}
        </span>
      </div>
      <progress
        value={value}
        max={Math.max(1, total)}
        aria-label={label ?? "Progress"}
      />
    </div>
  );
}
export function FormField({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Dialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    dialog?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="row between">
        <h2 id={titleId}>{title}</h2>
        <Button variant="ghost" aria-label="Close dialog" onClick={onClose}>
          <X />
        </Button>
      </div>
      {children}
    </dialog>
  );
}
export function Toast({
  message,
  error = false,
  onClose,
}: {
  message: string;
  error?: boolean;
  onClose: () => void;
}) {
  return (
    <div
      className={clsx("toast", error && "toast-error")}
      role={error ? "alert" : "status"}
    >
      {error ? <AlertCircle size={19} /> : <CheckCircle2 size={19} />}
      <span>{message}</span>
      <button type="button" onClick={onClose} aria-label="Dismiss notification">
        <X size={18} />
      </button>
    </div>
  );
}
export function AsyncState({
  kind = "empty",
  title,
  detail,
  retry,
}: {
  kind?: "empty" | "loading" | "error";
  title: string;
  detail?: string;
  retry?: () => void;
}) {
  if (kind === "loading") {
    return (
      <Card className="loading-card">
        <LoadingVisual label={title} />
        {detail && <p>{detail}</p>}
        {retry && (
          <Button variant="secondary" onClick={retry}>
            Try again
          </Button>
        )}
      </Card>
    );
  }
  const Icon =
    kind === "error" ? AlertCircle : kind === "empty" ? Inbox : null;
  return (
    <Card className="empty">
      {Icon && <Icon size={32} />}
      <h2>{title}</h2>
      {detail && <p>{detail}</p>}
      {retry && (
        <Button variant="secondary" onClick={retry}>
          Try again
        </Button>
      )}
    </Card>
  );
}
export function PageTitle({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-title">
      <div>
        <h1>{title}</h1>
        {detail && <p>{detail}</p>}
      </div>
      {children && <div className="row wrap">{children}</div>}
    </div>
  );
}
export function ActivityTags({ topic }: { topic: Topic }) {
  return (
    <div className="row wrap tags">
      <span>
        <ClipboardList size={15} />{" "}
        {topic.quizCount ? `MCQ (${topic.quizCount})` : "MCQ soon"}
      </span>
      <span>
        <Code2 size={15} />{" "}
        {topic.debugCount ? `Python (${topic.debugCount})` : "Python soon"}
      </span>
      <span>
        <BookOpen size={15} />{" "}
        {topic.caseMinutes
          ? `Case study (${topic.caseMinutes}m)`
          : "Case study soon"}
      </span>
    </div>
  );
}
export function TopicCard({
  topic,
  context,
  status,
}: {
  topic: Topic;
  context: string;
  status?: string;
}) {
  return (
    <Link className="topic-row" to={`/topics/${topic.id}`}>
      <div>
        <h3>{topic.title}</h3>
        <small>
          {context} · Published {formatDate(topic.updated)}
        </small>
        <ActivityTags topic={topic} />
      </div>
      {status && <StatusBadge status={status} />}
      <ArrowRight size={19} className="trailing" />
    </Link>
  );
}
export function ActivityCard({
  title,
  description,
  metadata,
  status,
  action,
  children,
  icon,
}: {
  title: string;
  description: string;
  metadata: string;
  status: string;
  action: ReactNode;
  children?: ReactNode;
  icon: ReactNode;
}) {
  return (
    <Card className="activity-card">
      <div className="row between">
        <span className="icon-box">{icon}</span>
        <StatusBadge status={status} />
      </div>
      <h2>{title}</h2>
      <small>{metadata}</small>
      <p>{description}</p>
      {children}
      <div className="activity-action">{action}</div>
    </Card>
  );
}
export function formatDate(date: string) {
  return new Date(date).toLocaleDateString("en-US", {
    timeZone: /^\d{4}-\d{2}-\d{2}$/.test(date) ? "UTC" : preferredTimezone(),
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
export function Confirm({
  title,
  message,
  action,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  action: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{message}</p>
      <div className="row end">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={onConfirm}>{action}</Button>
      </div>
    </Dialog>
  );
}
