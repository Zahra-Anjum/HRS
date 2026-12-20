import { Link } from "react-router-dom";
import UserLayout from "../components/UserLayout.jsx";
import { ComplainantMessage } from "../components/CaseMessagesPanel.jsx";
import { useMyMessages } from "../services/useMyMessages.js";

/** The complainant's inbox: every message the inquiry committee has sent about their reports. */
function UserMessages() {
  const { messages, error, replaceOne } = useMyMessages();
  const unread = (messages || []).filter((m) => m.unread).length;

  return (
    <UserLayout
      active="messages"
      title="Messages"
      subtitle="Requests and updates from the inquiry committee handling your reports. Replies go only to the committee and the Registrar."
    >
      {error && (
        <p role="alert" className="rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      )}

      {!error && !messages && <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading messages…</div>}

      {messages && messages.length === 0 && (
        <div className="rounded-sm border border-line bg-paper px-6 py-12 text-center">
          <p className="font-serif text-lg text-ink">No messages yet</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-text-soft">
            When the committee investigating one of your reports needs more information or schedules a hearing, the message will
            appear here, and you'll get an email asking you to sign in. Messages can't reach reports filed anonymously.
          </p>
          <Link to="/reports" className="mt-5 inline-block text-sm font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold">
            Go to my reports
          </Link>
        </div>
      )}

      {messages && messages.length > 0 && (
        <>
          <p className="text-sm text-text-soft">
            {unread > 0 ? `${unread} unread of ${messages.length}` : `${messages.length} message${messages.length === 1 ? "" : "s"}, all read`}
          </p>
          <ul className="mt-4 max-w-3xl space-y-3">
            {messages.map((m) => (
              <ComplainantMessage key={m.id} message={m} onUpdated={replaceOne} showCaseLink />
            ))}
          </ul>
        </>
      )}
    </UserLayout>
  );
}

export default UserMessages;
