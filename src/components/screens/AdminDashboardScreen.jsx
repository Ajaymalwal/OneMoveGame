import React, { useEffect, useMemo, useState } from "react";
import { adminAPI } from "../../services/api";
import TonIcon from "../TonIcon";

const formatNumber = (value, options = {}) =>
  new Intl.NumberFormat("en-US", options).format(Number(value || 0));

const formatDateTime = (value) => {
  if (!value) return "-";
  return new Date(value).toLocaleString();
};

const getUserName = (user) =>
  user?.telegramUsername ||
  user?.telegramFirstName ||
  user?.telegramId ||
  "Player";

const StatCard = ({ icon, label, value, sublabel, tone = "zinc" }) => {
  const toneClass = {
    zinc: "bg-white dark:bg-surface-dark border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-white",
    green:
      "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-100",
    amber:
      "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-100",
    blue: "bg-sky-50 dark:bg-sky-950/30 border-sky-200 dark:border-sky-800/60 text-sky-900 dark:text-sky-100",
    red: "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800/60 text-red-900 dark:text-red-100",
  }[tone];

  return (
    <div className={`rounded-lg border p-4 ${toneClass}`}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-bold uppercase text-zinc-500 dark:text-zinc-400">
          {label}
        </p>
        <span className="material-symbols-outlined text-[20px] opacity-70">
          {icon}
        </span>
      </div>
      <p className="mt-2 text-2xl font-extrabold">{value}</p>
      {sublabel ? (
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          {sublabel}
        </p>
      ) : null}
    </div>
  );
};

const MiniBars = ({ title, rows, valueKey = "value" }) => {
  const max = Math.max(1, ...rows.map((row) => Number(row[valueKey] || 0)));
  const chartWidth = Math.max(rows.length * 28, 240);

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-surface-dark">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
          {title}
        </h3>
        <span className="text-xs text-zinc-500 dark:text-zinc-400">
          {formatNumber(
            rows.reduce((sum, row) => sum + Number(row[valueKey] || 0), 0),
          )}
        </span>
      </div>
      <div className="overflow-x-auto pb-1">
        <div className="min-w-full" style={{ width: `${chartWidth}px` }}>
          <div className="flex h-32 items-end gap-1.5">
            {rows.map((row) => (
              <div
                key={row.date}
                className="flex flex-1 flex-col items-center gap-1"
              >
                <span className="mb-1 text-[9px] font-bold leading-none text-zinc-600 dark:text-zinc-300">
                  {formatNumber(row[valueKey] || 0)}
                </span>

                <div
                  className="mt-auto w-full rounded-t bg-primary/80"
                  style={{
                    height: `${Math.max(4, (Number(row[valueKey] || 0) / max) * 88)}px`,
                  }}
                  title={`${row.date}: ${row[valueKey] || 0}`}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
            <span>{rows[0]?.date || "-"}</span>
            <span>{rows[rows.length - 1]?.date || "-"}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

const RevenueBars = ({ title, rows, valueKey = "value", fractionDigits = 6 }) => {
  const max = Math.max(1e-9, ...rows.map((row) => Number(row[valueKey] || 0)));
  const chartWidth = Math.max(rows.length * 28, 240);

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-surface-dark">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-bold text-zinc-900 dark:text-white">{title}</h3>
        <span className="text-xs text-zinc-500 dark:text-zinc-400">
          {formatNumber(rows.reduce((sum, row) => sum + Number(row[valueKey] || 0), 0), { maximumFractionDigits: fractionDigits })}
        </span>
      </div>
      <div className="overflow-x-auto pb-1">
        <div className="min-w-full" style={{ width: `${chartWidth}px` }}>
          <div className="flex h-32 items-end gap-1.5">
            {rows.map((row) => (
              <div key={row.date} className="flex flex-1 flex-col items-center gap-1">
                <span className="mb-1 text-[9px] font-bold leading-none text-zinc-600 dark:text-zinc-300">
                  {formatNumber(row[valueKey] || 0, { maximumFractionDigits: fractionDigits })}
                </span>

                <div
                  className="mt-auto w-full rounded-t bg-primary/80"
                  style={{ height: `${Math.max(4, (Number(row[valueKey] || 0) / max) * 88)}px` }}
                  title={`${row.date}: ${row[valueKey] || 0}`}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
            <span>{rows[0]?.date || "-"}</span>
            <span>{rows[rows.length - 1]?.date || "-"}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

const StatusRows = ({ title, rows, amountLabel }) => (
  <div className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-surface-dark">
    <h3 className="text-sm font-bold text-zinc-900 dark:text-white">{title}</h3>
    <div className="mt-3 space-y-2">
      {rows.length === 0 ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          No records in this range.
        </p>
      ) : (
        rows.map((row) => (
          <div
            key={row._id || "unknown"}
            className="flex items-center justify-between gap-3 text-sm"
          >
            <span className="rounded bg-zinc-100 px-2 py-1 text-xs font-bold uppercase text-zinc-600 dark:bg-white/10 dark:text-zinc-300">
              {row._id || "unknown"}
            </span>
            <span className="text-right text-zinc-700 dark:text-zinc-300">
              {formatNumber(row.count)}
              {amountLabel && row[amountLabel]
                ? ` / ${formatNumber(row[amountLabel])}`
                : ""}
            </span>
          </div>
        ))
      )}
    </div>
  </div>
);

const AdminDashboardScreen = ({ onBack }) => {
  const [tab, setTab] = useState("overview");
  const [days, setDays] = useState(7);
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [userPage, setUserPage] = useState(1);
  const [userTotalPages, setUserTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("lastActiveAt");
  const [selectedUser, setSelectedUser] = useState(null);
  const [loading, setLoading] = useState(false);
  const [usersLoading, setUsersLoading] = useState(false);
  const [error, setError] = useState("");
  const [usersError, setUsersError] = useState("");

  // Task management state
  const [tasks, setTasks] = useState([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [tasksError, setTasksError] = useState("");
  const [editingTask, setEditingTask] = useState(null);
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    type: "channel",
    reward: 50,
    rewardCurrency: "coins",
    channelUsername: "",
    groupUsername: "",
    miniappUrl: "",
    videoUrl: "",
    order: 0,
    isActive: true,
  });

  const loadOverview = async () => {
    setLoading(true);
    setError("");
    try {
      const response = await adminAPI.getOverview({ days });
      setOverview(response.data);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load admin overview");
    } finally {
      setLoading(false);
    }
  };

  const loadUsers = async (page = userPage) => {
    setUsersLoading(true);
    setUsersError("");
    try {
      const response = await adminAPI.getUsers({
        page,
        limit: 25,
        search,
        sort,
        direction: "desc",
      });
      setUsers(response.data.items || []);
      setUserPage(response.data.page || 1);
      setUserTotalPages(response.data.totalPages || 1);
    } catch (err) {
      setUsersError(err.response?.data?.message || "Failed to load users");
    } finally {
      setUsersLoading(false);
    }
  };

  const loadUserDetail = async (id) => {
    setSelectedUser({ loading: true });
    try {
      const response = await adminAPI.getUserDetail(id);
      setSelectedUser(response.data);
    } catch (err) {
      setSelectedUser({
        error: err.response?.data?.message || "Failed to load user detail",
      });
    }
  };

  const loadTasks = async () => {
    setTasksLoading(true);
    setTasksError("");
    try {
      const token = localStorage.getItem("token");
      if (!token) {
        setTasksError("Authentication required. Please login again.");
        setTasksLoading(false);
        return;
      }
      const response = await fetch(
        `${import.meta.env.VITE_API_URL || "http://localhost:5000/api"}/tasks`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || "Failed to load tasks");
      }
      const data = await response.json();
      setTasks(Array.isArray(data) ? data : []);
    } catch (err) {
      setTasksError(err.message || "Failed to load tasks");
    } finally {
      setTasksLoading(false);
    }
  };

  const createTask = async () => {
    // Validate required fields
    if (!formData.title?.trim()) {
      setTasksError("Title is required");
      return;
    }
    if (Number(formData.reward) <= 0) {
      setTasksError("Reward must be greater than 0");
      return;
    }

    if (formData.type === "channel" && !formData.channelUsername?.trim()) {
      setTasksError(
        "Channel username or invite link is required for channel tasks",
      );
      return;
    }
    if (formData.type === "group" && !formData.groupUsername?.trim()) {
      setTasksError(
        "Group username or invite link is required for group tasks",
      );
      return;
    }
    if (formData.type === "miniapp" && !formData.miniappUrl?.trim()) {
      setTasksError("Mini app URL is required for mini app tasks");
      return;
    }
    if (formData.type === "video" && !formData.videoUrl?.trim()) {
      setTasksError("Video URL is required for video tasks");
      return;
    }

    try {
      const token = localStorage.getItem("token");
      if (!token) {
        setTasksError("Authentication required. Please login again.");
        return;
      }
      const payload = {
        ...formData,
        reward: Number(formData.reward),
      };
      const response = await fetch(
        `${import.meta.env.VITE_API_URL || "http://localhost:5000/api"}/tasks`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        },
      );
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || "Failed to create task");
      }
      await loadTasks();
      setFormData({
        title: "",
        description: "",
        type: "channel",
        reward: 0.001,
        channelUsername: "",
        rewardCurrency: "coins",
        groupUsername: "",
        miniappUrl: "",
        videoUrl: "",
        order: 0,
        isActive: true,
      });
      setEditingTask(null);
      setTasksError("");
    } catch (err) {
      setTasksError(err.message || "Failed to create task");
    }
  };

  const updateTask = async (id) => {
    // Validate required fields
    if (!formData.title?.trim()) {
      setTasksError("Title is required");
      return;
    }
    if (Number(formData.reward) < 0) {
      setTasksError("Reward cannot be negative");
      return;
    }
    if (formData.type === "channel" && !formData.channelUsername?.trim()) {
      setTasksError(
        "Channel username or invite link is required for channel tasks",
      );
      return;
    }
    if (formData.type === "group" && !formData.groupUsername?.trim()) {
      setTasksError(
        "Group username or invite link is required for group tasks",
      );
      return;
    }
    if (formData.type === "miniapp" && !formData.miniappUrl?.trim()) {
      setTasksError("Mini app URL is required for mini app tasks");
      return;
    }
    if (formData.type === "video" && !formData.videoUrl?.trim()) {
      setTasksError("Video URL is required for video tasks");
      return;
    }

    try {
      const token = localStorage.getItem("token");
      if (!token) {
        setTasksError("Authentication required. Please login again.");
        return;
      }
      const payload = {
        ...formData,
        reward: Number(formData.reward),
      };
      const response = await fetch(
        `${import.meta.env.VITE_API_URL || "http://localhost:5000/api"}/tasks/${id}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        },
      );
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || "Failed to update task");
      }
      await loadTasks();
      setFormData({
        title: "",
        description: "",
        type: "channel",
        reward: 50,
        channelUsername: "",
        groupUsername: "",
        rewardCurrency: "coins",
        miniappUrl: "",
        videoUrl: "",
        order: 0,
        isActive: true,
      });
      setEditingTask(null);
      setTasksError("");
    } catch (err) {
      setTasksError(err.message || "Failed to update task");
    }
  };

  const deleteTask = async (id) => {
    if (!confirm("Delete this task?")) return;
    try {
      const token = localStorage.getItem("token");
      if (!token) {
        setTasksError("Authentication required. Please login again.");
        return;
      }
      const response = await fetch(
        `${import.meta.env.VITE_API_URL || "http://localhost:5000/api"}/tasks/${id}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || "Failed to delete task");
      }
      await loadTasks();
    } catch (err) {
      setTasksError(err.message || "Failed to delete task");
    }
  };

  const handleEditTask = (task) => {
    setEditingTask(task._id);
    setFormData({
      title: task.title,
      description: task.description || "",
      type: task.type,
      reward: task.reward,
      rewardCurrency: task.rewardCurrency || "coins",
      channelUsername: task.channelUsername || "",
      groupUsername: task.groupUsername || "",
      miniappUrl: task.miniappUrl || "",
      videoUrl: task.videoUrl || "",
      order: task.order,
      isActive: task.isActive,
    });
  };

  const resetForm = () => {
    setEditingTask(null);
    setFormData({
      title: "",
      description: "",
      type: "channel",
      reward: 50,
      rewardCurrency: "coins",
      channelUsername: "",
      groupUsername: "",
      miniappUrl: "",
      videoUrl: "",
      order: 0,
      isActive: true,
    });
  };

  useEffect(() => {
    loadOverview();
  }, [days]);

  useEffect(() => {
    if (tab === "users") {
      loadUsers(1);
    }
  }, [tab, sort]);

  useEffect(() => {
    if (tab === "tasks") {
      loadTasks();
    }
  }, [tab]);

  const totals = overview?.totals || {};
  const balances = totals.balances || {};
  const dailyPuzzleSeries = useMemo(
    () =>
      overview?.series?.dailyPuzzle?.map((row) => ({
        date: row.date,
        value: row.attempts || 0,
      })) || [],
    [overview],
  );

  return (
    <div className="relative h-[100vh] w-full overflow-hidden bg-background-light dark:bg-background-dark">
      <div className="mx-auto flex h-full w-full max-w-5xl flex-col">
        <header className="border-b border-zinc-200 bg-background-light px-4 pb-3 pt-5 dark:border-white/10 dark:bg-background-dark sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-extrabold text-zinc-900 dark:text-white">
                Admin Panel
              </h1>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                Users, usage, rewards, payouts, and risk logs
              </p>
            </div>
            <button
              onClick={onBack}
              className="flex h-10 w-10 items-center justify-center rounded-lg bg-white text-zinc-700 shadow-sm dark:bg-white/10 dark:text-zinc-200"
              aria-label="Back"
            >
              <span className="material-symbols-outlined">arrow_back</span>
            </button>
          </div>

          <div className="mt-4 grid grid-cols-[1fr_auto_auto] gap-2">
            <div className="grid grid-cols-4 rounded-lg border border-zinc-200 bg-white p-1 dark:border-white/10 dark:bg-surface-dark">
              {[
                ["overview", "Overview"],
                ["users", "Users"],
                ["tasks", "Tasks"],
                ["payments", "Payments"],
              ].map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={`rounded-md px-2 py-2 text-xs font-bold ${
                    tab === id
                      ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                      : "text-zinc-500 dark:text-zinc-400"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <select
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
              className="rounded-lg border border-zinc-200 bg-white px-2 text-xs font-bold text-zinc-800 dark:border-white/10 dark:bg-surface-dark dark:text-white"
            >
              <option value={7}>7d</option>
              <option value={30}>30d</option>
              <option value={90}>90d</option>
            </select>
            <button
              onClick={() => {
                if (tab === "users") loadUsers(userPage);
                loadOverview();
              }}
              className="flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
              disabled={loading || usersLoading}
              aria-label="Refresh"
            >
              <span className="material-symbols-outlined text-[20px]">
                refresh
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          {error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
              {error}
            </div>
          ) : null}

          {tab === "overview" && (
            <div className="space-y-4 pb-8">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard
                  icon="group"
                  label="Total Users"
                  value={formatNumber(totals.users)}
                  sublabel={`+${formatNumber(totals.newUsersToday)} today`}
                  tone="green"
                />
                <StatCard
                  icon="bolt"
                  label="Active Today"
                  value={formatNumber(totals.activeToday)}
                  sublabel={`${formatNumber(totals.activeInRange)} active in range`}
                  tone="blue"
                />
                <StatCard
                  icon="sports_esports"
                  label="Games Played"
                  value={formatNumber(totals.games)}
                  sublabel={`${formatNumber(totals.winRate)}% win rate`}
                />
                <StatCard
                  icon="ads_click"
                  label="Ad Events"
                  value={formatNumber(totals.adEventsToday)}
                  sublabel={`${formatNumber(totals.rewardedAdsToday)} rewarded today`}
                  tone="amber"
                />
                <StatCard
                  icon="extension"
                  label="Puzzles Today"
                  value={formatNumber(totals.playedPuzzlesToday)}
                  sublabel={`${formatNumber(totals.generatedPuzzlesToday)} generated`}
                />
                <StatCard
                  icon="event_available"
                  label="Daily Attempts"
                  value={formatNumber(totals.dailyAttemptsToday)}
                  sublabel="Daily puzzle records today"
                />
                <StatCard
                  icon="account_balance_wallet"
                  label="Wallets Linked"
                  value={formatNumber(totals.usersWithWallet)}
                  sublabel={`${formatNumber(totals.usersWithAnyGame)} users played`}
                  tone="green"
                />
                <StatCard
                  icon="warning"
                  label="Risk Logs"
                  value={formatNumber(totals.suspiciousToday)}
                  sublabel="Suspicious events today"
                  tone={totals.suspiciousToday ? "red" : "zinc"}
                />
              </div>

              <div className="grid gap-3 lg:grid-cols-3">
                <MiniBars
                  title="New Users"
                  rows={overview?.series?.newUsers || []}
                />
                <MiniBars
                  title="Last Active Users"
                  rows={overview?.series?.lastActiveUsers || []}
                />
                <MiniBars
                  title="Games Played"
                  rows={overview?.series?.gamesPlayed || []}
                />
                <MiniBars
                  title="Ad Events"
                  rows={overview?.series?.adEvents || []}
                />
                <RevenueBars
                  title="Ad Estimated Price"
                  rows={overview?.series?.adEstimated || []}
                  fractionDigits={6}
                />
                <MiniBars
                  title="Daily Puzzle Attempts"
                  rows={dailyPuzzleSeries}
                />
                <StatusRows
                  title="Stars Payments"
                  rows={overview?.economy?.starsTopups || []}
                  amountLabel="starsAmount"
                />
                <StatusRows
                  title="TON Payouts"
                  rows={overview?.economy?.tonPayouts || []}
                  amountLabel="netAmount"
                />
              </div>

              <div className="grid gap-3 lg:grid-cols-3">
                <div className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-surface-dark">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                    Balances
                  </h3>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <div className="rounded-lg bg-zinc-100 p-3 dark:bg-white/10">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Coins
                      </p>
                      <p className="font-extrabold text-zinc-900 dark:text-white">
                        {formatNumber(balances.coins)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-zinc-100 p-3 dark:bg-white/10">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Stars
                      </p>
                      <p className="font-extrabold text-zinc-900 dark:text-white">
                        {formatNumber(balances.stars)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-emerald-50 p-3 dark:bg-emerald-950/30">
                      <p className="text-xs text-emerald-700 dark:text-emerald-300">
                        TON Balance
                      </p>
                      <p className="inline-flex items-center gap-1 font-extrabold text-emerald-700 dark:text-emerald-200">
                        <TonIcon className="h-4 w-4" />
                        {formatNumber(balances.tonBalance, {
                          maximumFractionDigits: 4,
                        })}
                      </p>
                    </div>
                    <div className="rounded-lg bg-amber-50 p-3 dark:bg-amber-950/30">
                      <p className="text-xs text-amber-700 dark:text-amber-300">
                        TON Pending
                      </p>
                      <p className="inline-flex items-center gap-1 font-extrabold text-amber-700 dark:text-amber-200">
                        <TonIcon className="h-4 w-4" />
                        {formatNumber(balances.tonPending, {
                          maximumFractionDigits: 4,
                        })}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-surface-dark">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                    Top Levels
                  </h3>
                  <div className="mt-3 space-y-2">
                    {(overview?.topLevels || []).map((level) => (
                      <div
                        key={level._id}
                        className="flex items-center justify-between text-sm"
                      >
                        <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                          Level {level._id}
                        </span>
                        <span className="text-zinc-500 dark:text-zinc-400">
                          {formatNumber(level.attempts)} attempts
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-surface-dark">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                    Recent Risk Logs
                  </h3>
                  <div className="mt-3 space-y-2">
                    {(overview?.recentSuspicious || []).map((log) => (
                      <div key={log._id} className="text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                            {log.reason}
                          </span>
                          <span className="text-xs text-zinc-500">
                            {log.telegramId || "-"}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {formatDateTime(log.createdAt)}
                        </p>
                      </div>
                    ))}
                    {overview?.recentSuspicious?.length ? null : (
                      <p className="text-sm text-zinc-500 dark:text-zinc-400">
                        No recent risk logs.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === "users" && (
            <div className="space-y-4 pb-8">
              <div className="grid grid-cols-[1fr_auto] gap-2">
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") loadUsers(1);
                  }}
                  placeholder="Search user, Telegram ID, referral, wallet"
                  className="min-w-0 rounded-lg border border-zinc-200 bg-white px-3 py-3 text-sm dark:border-white/10 dark:bg-surface-dark dark:text-white"
                />
                <button
                  onClick={() => loadUsers(1)}
                  className="flex h-11 w-11 items-center justify-center rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                  aria-label="Search"
                >
                  <span className="material-symbols-outlined text-[20px]">
                    search
                  </span>
                </button>
              </div>
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-3 text-sm dark:border-white/10 dark:bg-surface-dark dark:text-white"
              >
                <option value="lastActiveAt">Last active</option>
                <option value="createdAt">Created</option>
                <option value="totalGamesPlayed">Games</option>
                <option value="totalWins">Wins</option>
                <option value="coins">Coins</option>
                <option value="tonBalance">TON balance</option>
                <option value="currentLevel">Level</option>
              </select>

              {usersError ? (
                <p className="text-sm font-semibold text-red-600">
                  {usersError}
                </p>
              ) : null}

              <div className="space-y-2">
                {users.map((item) => (
                  <button
                    key={item._id}
                    onClick={() => loadUserDetail(item._id)}
                    className="w-full rounded-lg border border-zinc-200 bg-white p-4 text-left dark:border-white/10 dark:bg-surface-dark"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-bold text-zinc-900 dark:text-white">
                          {getUserName(item)}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {item.telegramId}
                        </p>
                      </div>
                      <span className="rounded bg-zinc-100 px-2 py-1 text-xs font-bold text-zinc-600 dark:bg-white/10 dark:text-zinc-300">
                        L{item.currentLevel}
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-4 gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span>{formatNumber(item.totalGamesPlayed)} games</span>
                      <span>{formatNumber(item.totalWins)} wins</span>
                      <span>{formatNumber(item.coins)} coins</span>
                      <span>
                        {formatNumber(item.tonBalance, {
                          maximumFractionDigits: 3,
                        })}{" "}
                        TON
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                      Active: {formatDateTime(item.lastActiveAt)}
                    </p>
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between">
                <button
                  onClick={() => loadUsers(Math.max(1, userPage - 1))}
                  disabled={userPage <= 1 || usersLoading}
                  className="rounded-lg border border-zinc-200 px-3 py-2 text-xs font-bold text-zinc-700 disabled:opacity-40 dark:border-white/10 dark:text-zinc-300"
                >
                  Prev
                </button>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  Page {userPage} of {userTotalPages}
                </span>
                <button
                  onClick={() =>
                    loadUsers(Math.min(userTotalPages, userPage + 1))
                  }
                  disabled={userPage >= userTotalPages || usersLoading}
                  className="rounded-lg border border-zinc-200 px-3 py-2 text-xs font-bold text-zinc-700 disabled:opacity-40 dark:border-white/10 dark:text-zinc-300"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {tab === "payments" && (
            <div className="space-y-4 pb-8">
              <div className="grid gap-3 lg:grid-cols-2">
                <StatusRows
                  title="Stars Payments"
                  rows={overview?.economy?.starsTopups || []}
                  amountLabel="starsAmount"
                />
                <StatusRows
                  title="TON Payouts"
                  rows={overview?.economy?.tonPayouts || []}
                  amountLabel="netAmount"
                />
                <StatusRows
                  title="Store Transactions"
                  rows={overview?.economy?.storeTransactions || []}
                  amountLabel="amount"
                />
              </div>
              <button
                onClick={() => {
                  window.location.hash = "admin-payouts";
                }}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-extrabold text-zinc-900"
              >
                <span className="material-symbols-outlined text-[20px]">
                  payments
                </span>
                Open Payout Audit
              </button>
            </div>
          )}

          {tab === "tasks" && (
            <div className="space-y-4 pb-8">
              {tasksError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
                  {tasksError}
                </div>
              ) : null}

              {/* Create/Edit Task Form */}
              <div className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-surface-dark">
                <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                  {editingTask ? "Edit Task" : "Create New Task"}
                </h3>
                <div className="mt-4 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="text"
                      placeholder="Title"
                      value={formData.title}
                      onChange={(e) =>
                        setFormData({ ...formData, title: e.target.value })
                      }
                      className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-surface-dark dark:text-white"
                    />
                    <select
                      value={formData.type}
                      onChange={(e) =>
                        setFormData({ ...formData, type: e.target.value })
                      }
                      className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-surface-dark dark:text-white"
                    >
                      <option value="channel">Channel Follow</option>
                      <option value="group">Group Join</option>
                      <option value="miniapp">Mini App Launch</option>
                      <option value="video">Video Watch</option>
                      <option value="custom">Custom</option>
                    </select>
                  </div>

                  <input
                    type="text"
                    placeholder="Description"
                    value={formData.description}
                    onChange={(e) =>
                      setFormData({ ...formData, description: e.target.value })
                    }
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-surface-dark dark:text-white"
                  />

                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="number"
                      placeholder="Reward"
                      min="0"
                      step="0.001"
                      value={formData.reward}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          reward: e.target.value || "",
                        })
                      }
                      className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-surface-dark dark:text-white"
                    />
                    <select
                      value={formData.rewardCurrency}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          rewardCurrency: e.target.value,
                        })
                      }
                      className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-surface-dark dark:text-white"
                    >
                      <option value="coins">Coins 🪙</option>
                      <option value="ton">TON 💎</option>
                      <option value="tickets">Tickets 🎫</option>
                    </select>
                  </div>

                  <input
                    type="number"
                    placeholder="Order"
                    min="0"
                    value={formData.order}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        order: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-surface-dark dark:text-white"
                  />

                  {formData.type === "channel" && (
                    <input
                      type="text"
                      placeholder="Channel Username or Invite Link (e.g., @myChannel or https://t.me/+AbCd123...)"
                      value={formData.channelUsername}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          channelUsername: e.target.value,
                        })
                      }
                      className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-surface-dark dark:text-white"
                    />
                  )}

                  {formData.type === "group" && (
                    <input
                      type="text"
                      placeholder="Group Username or Invite Link (e.g., @myGroup or https://t.me/+AbCd123...)"
                      value={formData.groupUsername}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          groupUsername: e.target.value,
                        })
                      }
                      className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-surface-dark dark:text-white"
                    />
                  )}

                  {formData.type === "miniapp" && (
                    <input
                      type="url"
                      placeholder="Mini App URL"
                      value={formData.miniappUrl}
                      onChange={(e) =>
                        setFormData({ ...formData, miniappUrl: e.target.value })
                      }
                      className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-surface-dark dark:text-white"
                    />
                  )}

                  {formData.type === "video" && (
                    <input
                      type="url"
                      placeholder="Video URL"
                      value={formData.videoUrl}
                      onChange={(e) =>
                        setFormData({ ...formData, videoUrl: e.target.value })
                      }
                      className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-surface-dark dark:text-white"
                    />
                  )}

                  <label className="flex items-center gap-2 text-sm font-medium text-zinc-700 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={formData.isActive}
                      onChange={(e) =>
                        setFormData({ ...formData, isActive: e.target.checked })
                      }
                      className="rounded"
                    />
                    Active
                  </label>

                  <div className="flex gap-2">
                    <button
                      onClick={() =>
                        editingTask ? updateTask(editingTask) : createTask()
                      }
                      disabled={tasksLoading || !formData.title}
                      className="flex-1 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-zinc-900 disabled:opacity-50"
                    >
                      {tasksLoading
                        ? "Saving..."
                        : editingTask
                          ? "Update Task"
                          : "Create Task"}
                    </button>
                    {editingTask && (
                      <button
                        onClick={resetForm}
                        className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-bold text-zinc-700 dark:border-white/10 dark:text-zinc-300"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Tasks List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                    All Tasks ({tasks.length})
                  </h3>
                  <button
                    onClick={loadTasks}
                    disabled={tasksLoading}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-700 dark:border-white/10 dark:text-zinc-300"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      refresh
                    </span>
                  </button>
                </div>

                {tasksLoading ? (
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    Loading tasks...
                  </p>
                ) : tasks.length === 0 ? (
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    No tasks yet. Create one above!
                  </p>
                ) : (
                  <div className="space-y-2">
                    {tasks.map((task) => (
                      <div
                        key={task._id}
                        className="rounded-lg border border-zinc-200 bg-white p-3 dark:border-white/10 dark:bg-surface-dark"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <h4 className="font-bold text-zinc-900 dark:text-white">
                                {task.title}
                              </h4>
                              <span className="rounded-full bg-zinc-100 px-2 py-1 text-xs font-bold text-zinc-600 dark:bg-white/10 dark:text-zinc-300">
                                {task.type}
                              </span>
                              {task.isActive ? (
                                <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-bold text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-300">
                                  Active
                                </span>
                              ) : (
                                <span className="rounded-full bg-zinc-200 px-2 py-1 text-xs font-bold text-zinc-600 dark:bg-white/10 dark:text-zinc-400">
                                  Inactive
                                </span>
                              )}
                            </div>
                            {task.description && (
                              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                                {task.description}
                              </p>
                            )}
                            <div className="mt-2 flex gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                              <span>
                                {task.rewardCurrency === "ton"
                                  ? "💎"
                                  : task.rewardCurrency === "tickets"
                                    ? "🎫"
                                    : "🪙"}{" "}
                                {task.reward} {task.rewardCurrency}
                              </span>
                              <span>
                                📊 {task.completionCount || 0} completions
                              </span>
                              <span>#{task.order}</span>
                            </div>
                          </div>
                          <div className="flex gap-1">
                            <button
                              onClick={() => handleEditTask(task)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300"
                              title="Edit"
                            >
                              <span className="material-symbols-outlined text-[16px]">
                                edit
                              </span>
                            </button>
                            <button
                              onClick={() => deleteTask(task._id)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-300"
                              title="Delete"
                            >
                              <span className="material-symbols-outlined text-[16px]">
                                delete
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {selectedUser ? (
        <div className="fixed inset-0 z-50 bg-black/40 p-3">
          <div className="mx-auto flex h-full max-w-2xl flex-col overflow-hidden rounded-lg bg-white dark:bg-surface-dark">
            <div className="flex items-center justify-between border-b border-zinc-200 p-4 dark:border-white/10">
              <div>
                <h2 className="text-lg font-extrabold text-zinc-900 dark:text-white">
                  {selectedUser.user
                    ? getUserName(selectedUser.user)
                    : "User Detail"}
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {selectedUser.user?.telegramId || ""}
                </p>
              </div>
              <button
                onClick={() => setSelectedUser(null)}
                className="flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 dark:bg-white/10 dark:text-zinc-200"
                aria-label="Close"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {selectedUser.loading ? (
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  Loading...
                </p>
              ) : selectedUser.error ? (
                <p className="text-sm font-semibold text-red-600">
                  {selectedUser.error}
                </p>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-2">
                    <StatCard
                      icon="sports_esports"
                      label="Games"
                      value={formatNumber(selectedUser.user?.totalGamesPlayed)}
                      sublabel={`${formatNumber(selectedUser.user?.totalWins)} wins`}
                    />
                    <StatCard
                      icon="stairs"
                      label="Level"
                      value={formatNumber(selectedUser.user?.currentLevel)}
                      sublabel={`${formatNumber(selectedUser.user?.completedLevelsCount)} completed`}
                    />
                    <StatCard
                      icon="monetization_on"
                      label="Coins"
                      value={formatNumber(selectedUser.user?.coins)}
                    />
                    <StatCard
                      icon="account_balance_wallet"
                      label="TON"
                      value={formatNumber(selectedUser.user?.tonBalance, {
                        maximumFractionDigits: 4,
                      })}
                      sublabel={`${formatNumber(selectedUser.user?.tonPending, { maximumFractionDigits: 4 })} pending`}
                    />
                  </div>

                  <div className="rounded-lg bg-zinc-100 p-3 text-xs text-zinc-700 dark:bg-white/10 dark:text-zinc-300">
                    <p>
                      Created: {formatDateTime(selectedUser.user?.createdAt)}
                    </p>
                    <p>
                      Last active:{" "}
                      {formatDateTime(selectedUser.user?.lastActiveAt)}
                    </p>
                    <p>Wallet: {selectedUser.user?.tonWalletAddress || "-"}</p>
                    <p>Referral: {selectedUser.user?.referralCode || "-"}</p>
                  </div>

                  {[
                    [
                      "Recent Store Transactions",
                      selectedUser.economyTransactions,
                      (item) =>
                        `${item.itemId} / ${item.currencyUsed} ${item.amountCharged}`,
                    ],
                    [
                      "Stars Payments",
                      selectedUser.starsTopups,
                      (item) =>
                        `${item.packageId} / ${item.status} / ${item.starsAmount} stars`,
                    ],
                    [
                      "TON Payouts",
                      selectedUser.tonPayouts,
                      (item) =>
                        `${item.source} / ${item.status} / ${item.netAmount} TON`,
                    ],
                    [
                      "Risk Logs",
                      selectedUser.suspiciousLogs,
                      (item) => `${item.reason}`,
                    ],
                    [
                      "Ad Events",
                      selectedUser.adEvents,
                      (item) => `${item.eventName} / ${item.status}`,
                    ],
                    [
                      "Daily Puzzle Attempts",
                      selectedUser.dailyPuzzleAttempts,
                      (item) =>
                        `${item.date} / ${item.solved ? "solved" : "not solved"}`,
                    ],
                  ].map(([title, rows, render]) => (
                    <div
                      key={title}
                      className="rounded-lg border border-zinc-200 p-4 dark:border-white/10"
                    >
                      <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                        {title}
                      </h3>
                      <div className="mt-3 space-y-2">
                        {(rows || []).slice(0, 6).map((item) => (
                          <div
                            key={item._id}
                            className="flex items-center justify-between gap-3 text-sm"
                          >
                            <span className="min-w-0 truncate text-zinc-700 dark:text-zinc-300">
                              {render(item)}
                            </span>
                            <span className="shrink-0 text-xs text-zinc-500">
                              {formatDateTime(item.createdAt || item.updatedAt)}
                            </span>
                          </div>
                        ))}
                        {rows?.length ? null : (
                          <p className="text-sm text-zinc-500 dark:text-zinc-400">
                            No records.
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default AdminDashboardScreen;
