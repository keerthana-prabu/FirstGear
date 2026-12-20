
import React, { useState } from "react";
import {
  CalendarDays,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Send,
  CalendarCheck,
  ClipboardList,
  Trash2,
  Info,
} from "lucide-react";

// Temporary leave request records.
// Later, these will be fetched from PocketBase.
const initialRequests = [
  {
    id: 1,
    type: "Personal Leave",
    fromDate: "2026-12-22",
    toDate: "2026-12-22",
    reason: "Personal commitment.",
    status: "Pending",
    submittedOn: "19 Dec 2026",
  },
  {
    id: 2,
    type: "Medical Leave",
    fromDate: "2026-12-10",
    toDate: "2026-12-11",
    reason: "Medical appointment and recovery.",
    status: "Approved",
    submittedOn: "08 Dec 2026",
  },
  {
    id: 3,
    type: "Personal Leave",
    fromDate: "2026-11-25",
    toDate: "2026-11-25",
    reason: "Family function.",
    status: "Rejected",
    submittedOn: "20 Nov 2026",
  },
];

// Display a badge according to request status.
function StatusBadge({ status }) {
  const styles = {
    Pending: "bg-amber-50 text-amber-700",
    Approved: "bg-green-50 text-green-700",
    Rejected: "bg-red-50 text-red-700",
  };

  const icons = {
    Pending: <Clock size={14} />,
    Approved: <CheckCircle2 size={14} />,
    Rejected: <XCircle size={14} />,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
        styles[status]
      }`}
    >
      {icons[status]}
      {status}
    </span>
  );
}

// Convert date into a readable format.
function formatDate(dateString) {
  if (!dateString) return "-";

  return new Date(`${dateString}T00:00:00`).toLocaleDateString(
    "en-IN",
    {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }
  );
}

// Calculate the number of leave days.
function calculateDays(fromDate, toDate) {
  if (!fromDate || !toDate) return 0;

  const start = new Date(`${fromDate}T00:00:00`);
  const end = new Date(`${toDate}T00:00:00`);

  const difference = end.getTime() - start.getTime();

  return Math.floor(difference / (1000 * 60 * 60 * 24)) + 1;
}

// Reusable summary card.
function SummaryCard({ title, value, description, icon, color }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">{title}</p>
        <div className={`rounded-lg p-2 ${color}`}>
          {icon}
        </div>
      </div>

      <p className="mt-3 text-3xl font-bold text-slate-900">
        {value}
      </p>

      <p className="mt-1 text-xs text-slate-500">
        {description}
      </p>
    </div>
  );
}

// Main leave request page.
export default function LeaveRequest() {
  const [requests, setRequests] = useState(initialRequests);

  // Form fields.
  const [leaveType, setLeaveType] = useState("Personal Leave");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [reason, setReason] = useState("");

  // Search and filter.
  const [filter, setFilter] = useState("All");

  // Feedback messages.
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Calculate request statistics.
  const totalRequests = requests.length;

  const pendingRequests = requests.filter(
    (request) => request.status === "Pending"
  ).length;

  const approvedRequests = requests.filter(
    (request) => request.status === "Approved"
  ).length;

  // Filter leave request history.
  const filteredRequests = requests.filter(
    (request) =>
      filter === "All" || request.status === filter
  );

  // Submit a new leave request.
  const handleSubmit = (event) => {
    event.preventDefault();

    setError("");
    setSuccess("");

    // Check mandatory fields.
    if (!fromDate || !toDate || !reason.trim()) {
      setError("Please complete all required fields.");
      return;
    }

    // Ensure the dates are valid.
    if (toDate < fromDate) {
      setError("End date cannot be before the start date.");
      return;
    }

    // Calculate the duration.
    const leaveDays = calculateDays(fromDate, toDate);

    // Create a new request.
    const newRequest = {
      id: Date.now(),
      type: leaveType,
      fromDate,
      toDate,
      reason: reason.trim(),
      status: "Pending",
      submittedOn: new Date().toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
    };

    // Add the new request to the list.
    setRequests((previousRequests) => [
      newRequest,
      ...previousRequests,
    ]);

    setSuccess(
      `Leave request submitted successfully for ${leaveDays} day(s).`
    );

    // Clear the form.
    setLeaveType("Personal Leave");
    setFromDate("");
    setToDate("");
    setReason("");
  };

  // Cancel a pending request in demo mode.
  const cancelRequest = (requestId) => {
    setRequests((previousRequests) =>
      previousRequests.filter(
        (request) => request.id !== requestId
      )
    );

    setSuccess("Pending leave request cancelled.");
    setError("");
  };

  const leaveDays = calculateDays(fromDate, toDate);

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-7xl">

        {/* Page heading */}
        <div className="mb-8">
          <p className="text-sm font-medium text-blue-600">
            Instructor Portal
          </p>

          <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
            Leave Requests
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Apply for leave and monitor your request status.
          </p>
        </div>

        {/* Summary cards */}
        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <SummaryCard
            title="Total Requests"
            value={totalRequests}
            description="All submitted requests"
            icon={<ClipboardList className="h-5 w-5 text-blue-600" />}
            color="bg-blue-50"
          />

          <SummaryCard
            title="Pending Requests"
            value={pendingRequests}
            description="Waiting for admin approval"
            icon={<Clock className="h-5 w-5 text-amber-600" />}
            color="bg-amber-50"
          />

          <SummaryCard
            title="Approved Requests"
            value={approvedRequests}
            description="Approved leave requests"
            icon={<CheckCircle2 className="h-5 w-5 text-green-600" />}
            color="bg-green-50"
          />
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-5">

          {/* Leave application form */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
            <div className="mb-5 flex items-center gap-2">
              <CalendarCheck className="h-5 w-5 text-blue-600" />

              <h2 className="text-lg font-bold text-slate-900">
                Apply for Leave
              </h2>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">

              {/* Leave type */}
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Leave Type
                </label>

                <select
                  value={leaveType}
                  onChange={(event) => setLeaveType(event.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500"
                >
                  <option>Personal Leave</option>
                  <option>Medical Leave</option>
                  <option>Emergency Leave</option>
                </select>
              </div>

              {/* Start date */}
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Start Date
                </label>

                <input
                  type="date"
                  value={fromDate}
                  min="2026-12-19"
                  onChange={(event) => {
                    setFromDate(event.target.value);
                    setError("");
                    setSuccess("");
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500"
                />
              </div>

              {/* End date */}
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  End Date
                </label>

                <input
                  type="date"
                  value={toDate}
                  min={fromDate || "2026-12-19"}
                  onChange={(event) => {
                    setToDate(event.target.value);
                    setError("");
                    setSuccess("");
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500"
                />
              </div>

              {/* Duration preview */}
              {fromDate && toDate && toDate >= fromDate && (
                <div className="flex items-center gap-2 rounded-lg bg-blue-50 p-3 text-sm text-blue-700">
                  <CalendarDays size={18} />
                  Leave duration: {leaveDays} day(s)
                </div>
              )}

              {/* Reason */}
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Reason for Leave
                </label>

                <textarea
                  value={reason}
                  onChange={(event) => {
                    setReason(event.target.value);
                    setError("");
                    setSuccess("");
                  }}
                  rows={4}
                  placeholder="Explain why you need leave..."
                  className="w-full rounded-lg border border-slate-200 p-3 text-sm outline-none focus:border-blue-500"
                />
              </div>

              {/* Error message */}
              {error && (
                <div className="flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                  <AlertCircle size={17} />
                  {error}
                </div>
              )}

              {/* Success message */}
              {success && (
                <div className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-700">
                  <CheckCircle2 size={17} />
                  {success}
                </div>
              )}

              {/* Submit button */}
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700"
              >
                <Send size={17} />
                Submit Leave Request
              </button>

            </form>
          </div>

          {/* Request history */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-3">
            <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Request History
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  Review your previous leave applications.
                </p>
              </div>

              <select
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
              >
                <option value="All">All Requests</option>
                <option value="Pending">Pending</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
              </select>
            </div>

            <div className="space-y-4">
              {filteredRequests.length > 0 ? (
                filteredRequests.map((request) => (
                  <div
                    key={request.id}
                    className="rounded-xl border border-slate-200 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-semibold text-slate-800">
                          {request.type}
                        </h3>

                        <p className="mt-1 text-xs text-slate-500">
                          Submitted on {request.submittedOn}
                        </p>
                      </div>

                      <StatusBadge status={request.status} />
                    </div>

                    <div className="mt-4 flex flex-wrap gap-4 text-sm text-slate-600">
                      <div className="flex items-center gap-2">
                        <CalendarDays size={16} className="text-blue-600" />
                        {formatDate(request.fromDate)}
                      </div>

                      <div className="flex items-center gap-2">
                        <ArrowRight size={15} className="text-slate-400" />
                        {formatDate(request.toDate)}
                      </div>
                    </div>

                    <div className="mt-3 rounded-lg bg-slate-50 p-3">
                      <p className="text-xs font-medium text-slate-500">
                        Reason
                      </p>

                      <p className="mt-1 text-sm text-slate-700">
                        {request.reason}
                      </p>
                    </div>

                    {request.status === "Pending" && (
                      <button
                        type="button"
                        onClick={() => cancelRequest(request.id)}
                        className="mt-4 flex items-center gap-2 text-xs font-semibold text-red-600 hover:text-red-700"
                      >
                        <Trash2 size={14} />
                        Cancel Request
                      </button>
                    )}
                  </div>
                ))
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">
                  <ClipboardList className="mx-auto h-8 w-8 text-slate-400" />

                  <h3 className="mt-3 font-semibold text-slate-800">
                    No requests found
                  </h3>

                  <p className="mt-1 text-sm text-slate-500">
                    No leave requests match this filter.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Information notice */}
        <div className="mt-6 flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50 p-4">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />

          <div>
            <p className="text-sm font-semibold text-blue-900">
              Leave approval information
            </p>

            <p className="mt-1 text-sm text-blue-700">
              Submitted requests remain pending until the administrator
              reviews them. Approved leave will be reflected in your
              teaching schedule after integration with the scheduling
              system.
            </p>
          </div>
        </div>

      </div>
    </div>
  );
}
