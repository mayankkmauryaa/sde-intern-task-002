import { useState, useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";

interface Bill {
  id: string;
  title: string;
  totalCents: number;
  shares: Share[];
}

interface Share {
  id: string;
  memberId: string;
  amountCents: number;
  paidAt: string | null;
}

export const Route = {
  path: "/home/:homeId/bills",
  component: () => {
    const navigate = useNavigate();
    const [homeId] = navigate().pathname?.split("/") || ["1"];
    const [billsState, setBillsState] = useState<Bill[]>([]);
    const [loading, setLoading] = useState(true);
    const [errorState, setErrorState] = useState<string | null>(null);
    const [paymentsInFlight, setPaymentsInFlight] = useState<Set<string>>(
      new Set(),
    );

    useEffect(() => {
      let cancelled = false;

      async function loadBills() {
        setLoading(true);
        setErrorState(null);
        try {
          const res = await fetch(`/api/homes/${homeId}/bills`, {
            credentials: "include",
          });
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.error || "Failed to fetch bills");
          }
          const data = await res.json<{ bills: Bill[] }>();
          if (!cancelled) setBillsState(data.bills);
        } catch (e: any) {
          if (!cancelled) setErrorState(e.message);
        } finally {
          if (!cancelled) setLoading(false);
        }
      }

      loadBills();

      return () => {
        cancelled = true;
      };
    }, [homeId]);

    if (loading) {
      return (
        <main style={{ padding: 24, fontFamily: "system-ui, sans-serif" }}>
          <h1>Bill Splitter</h1>
          <div>Loading bills...</div>
        </main>
      );
    }

    if (errorState) {
      return (
        <main style={{ padding: 24, fontFamily: "system-ui, sans-serif" }}>
          <h1>Bill Splitter</h1>
          <div style={{ color: "red" }}>Error: {errorState}</div>
        </main>
      );
    }

    if (billsState.length === 0) {
      return (
        <main style={{ padding: 24, fontFamily: "system-ui, sans-serif" }}>
          <h1>Bill Splitter</h1>
          <div>No bills found for this home.</div>
          <p>Add a bill to get started.</p>
        </main>
      );
    }

    return (
      <main style={{ padding: 24, fontFamily: "system-ui, sans-serif" }}>
        <h1>Bill Splitter</h1>

        <h2>Bills for Home {homeId}</h2>

        {billsState.map((bill) => (
          <div
            key={bill.id}
            style={{
              marginBottom: 24,
              paddingBottom: 16,
              borderBottom: "1px solid #e2e8f0",
            }}
          >
            <h3>
              {bill.title} — {bill.totalCents}¢
            </h3>
            <p>
              {"Shares:"}
              {bill.shares.map((share) => (
                <span key={share.id}>
                  {share.paidAt ? (
                    <span style={{ textDecoration: "line-through" }}>
                      Member {share.memberId}: {share.amountCents}¢ Paid
                    </span>
                  ) : (
                    <span>
                      Member {share.memberId}: {share.amountCents}¢ Unpaid
                    </span>
                  )}
                </span>
              ))}
            </p>

            <p>
              <button
                disabled={paymentsInFlight.has(bill.id)}
                onClick={async () => {
                  const key = crypto.randomUUID();
                  setPaymentsInFlight((prev) => new Set(prev).add(bill.id));
                  try {
                    // Pay the first unpaid share
                    const firstUnpaid = bill.shares.find((s) => !s.paidAt);
                    if (!firstUnpaid) {
                      alert("All shares are already paid!");
                      return;
                    }
                    const res = await fetch(
                      `/api/bills/${bill.id}/shares/${firstUnpaid.id}/pay`,
                      {
                        method: "POST",
                        headers: {
                          "Content-Type": "application/json",
                          "Idempotency-Key": key,
                        },
                        credentials: "include",
                      },
                    );
                    if (!res.ok) {
                      const err = await res.json();
                      throw new Error(err.error || "Payment failed");
                    }
                    const data = await res.json();
                    // Refresh bills after successful payment
                    loadBills();
                  } catch (e: any) {
                    setErrorState(e.message);
                  } finally {
                    setPaymentsInFlight((prev) =>
                      new Set(prev).delete(bill.id),
                    );
                  }
                }}
              >
                Pay first share ({firstUnpaid?.amountCents || 0}¢)
              </button>
            </p>
          </div>
        ))}

        <h3>Member Balances</h3>
        <p>
          <button
            onClick={async () => {
              setLoading(true);
              setErrorState(null);
              try {
                const res = await fetch(`/api/homes/${homeId}/balances`, {
                  credentials: "include",
                });
                if (!res.ok) throw new Error("Failed to fetch balances");
                const data = await res.json<{
                  balances: {
                    memberId: string;
                    name: string;
                    outstandingCents: number;
                  }[];
                }>();
                alert(JSON.stringify(data.balances, null, 2));
              } catch (e: any) {
                setErrorState(e.message);
              } finally {
                setLoading(false);
              }
            }}
          >
            View Balances
          </button>
        </p>
      </main>
    );
  },
};
