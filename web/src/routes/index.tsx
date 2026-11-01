import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

interface Share {
  id: string;
  memberId: string;
  amountCents: number;
  paidAt: string | null;
}

interface Bill {
  id: string;
  title: string;
  totalCents: number;
  shares: Share[];
}

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  const [homeId, setHomeId] = useState("1");
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paymentsInFlight, setPaymentsInFlight] = useState<Set<string>>(
    new Set(),
  );

  useEffect(() => {
    async function loadBills() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/homes/${homeId}/bills`, {
          credentials: "include",
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || "Failed to fetch bills");
        }
        const data = await res.json<{ bills: Bill[] }>();
        setBills(data.bills);
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    }

    loadBills();

    return () => {};
  }, [homeId]);

  const handlePay = async (billId: string, shareId: string) => {
    const key = crypto.randomUUID();
    setPaymentsInFlight((prev) => new Set(prev).add(billId));
    try {
      const res = await fetch(`/api/bills/${billId}/shares/${shareId}/pay`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Payment failed");
      }
      const data = await res.json();
      // Refresh bills after successful payment
      loadBills();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setPaymentsInFlight((prev) => new Set(prev).delete(billId));
    }
  };

  if (loading) {
    return (
      <main style={{ padding: 24, fontFamily: "system-ui, sans-serif" }}>
        <h1>Bill Splitter</h1>
        <div>Loading bills...</div>
      </main>
    );
  }

  if (error) {
    return (
      <main style={{ padding: 24, fontFamily: "system-ui, sans-serif" }}>
        <h1>Bill Splitter</h1>
        <div style={{ color: "red" }}>Error: {error}</div>
      </main>
    );
  }

  if (bills.length === 0) {
    return (
      <main style={{ padding: 24, fontFamily: "system-ui, sans-serif" }}>
        <h1>Bill Splitter</h1>
        <div>No bills found for this home.</div>
        <p>Add a bill to get started.</p>
        <button
          onClick={() => setHomeId(crypto.randomUUID().slice(0, 8))}
          style={{ marginTop: 8 }}
        >
          Create a home (new ID)
        </button>
      </main>
    );
  }

  return (
    <main style={{ padding: 24, fontFamily: "system-ui, sans-serif" }}>
      <h1>Bill Splitter</h1>

      <div>
        <h2>Home {homeId}</h2>
        <button
          onClick={() => setHomeId(crypto.randomUUID().slice(0, 8))}
          style={{ marginBottom: 16, marginRight: 8 }}
        >
          New Home
        </button>
      </div>

      {bills.map((bill) => (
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
              onClick={() => handlePay(bill.id, bill.shares[0].id)}
            >
              Pay first share ({bill.shares[0].amountCents}¢)
            </button>
          </p>
        </div>
      ))}

      <h3>Member Balances</h3>
      <p>
        <button
          onClick={async () => {
            setLoading(true);
            setError(null);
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
              setError(e.message);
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
}
