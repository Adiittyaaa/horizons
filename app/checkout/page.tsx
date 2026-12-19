"use client";

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { useAuth } from '@/lib/AuthContext';

function CheckoutContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, upgradeToPro } = useAuth();

  const [isProcessing, setIsProcessing] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Check for success/canceled params from Stripe redirect
  const success = searchParams.get('success');
  const canceled = searchParams.get('canceled');
  const sessionId = searchParams.get('session_id');

  // Auto-handle success/canceled from URL params
  if (success === 'true' && sessionId && !paymentSuccess) {
    setPaymentSuccess(true);
    // upgradeToPro will be called after we verify server-side, but we can optimistically redirect
    setTimeout(() => {
      router.push('/dashboard');
      router.refresh();
    }, 1500);
  }

  if (canceled === 'true') {
    setFormError('Payment was canceled. Please try again.');
  }

  const handleCheckout = async () => {
    if (!user?.email) {
      setFormError('Please sign in first.');
      router.push('/login');
      return;
    }

    setIsProcessing(true);
    setFormError(null);

    try {
      const res = await fetch('/api/stripe/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user.email, origin: window.location.origin }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to create checkout session');
      }

      if (data.url) {
        // Redirect to Stripe Checkout
        window.location.href = data.url;
      }
    } catch (err: any) {
      setIsProcessing(false);
      setFormError(err.message || 'Something went wrong. Please try again.');
    }
  };

  return (
    <div className="bg-slate-950 text-white min-h-screen flex flex-col font-body-md antialiased relative selection:bg-secondary selection:text-on-secondary">
      {/* Decorative Glow */}
      <div className="absolute top-20 left-1/4 w-[400px] h-[400px] bg-secondary/5 rounded-full blur-[100px] pointer-events-none -z-10"></div>

      <Navbar />

      <main className="flex-grow w-full max-w-7xl mx-auto px-6 py-24 pt-[120px] relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">

          {/* Left Column: Order Summary */}
          <div className="lg:col-span-5 flex flex-col gap-8">
            <header>
              <div className="flex items-center gap-2 text-secondary font-label-mono text-xs uppercase tracking-widest mb-2 font-bold">
                <span className="material-symbols-outlined text-[18px]">verified</span>
                SECURE CHECKOUT
              </div>
              <h1 className="font-display-xl text-display-xl text-white tracking-tight mb-4 font-black">
                Unlock Complete Funnel Insights
              </h1>
              <p className="font-body-lg text-slate-400 leading-relaxed text-sm">
                Upgrade to the Pro scan tier to unlock all conversion leak reports, diagnostic code fixes, and revenue intelligence simulations.
              </p>
            </header>

            {/* Product Summary Card */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm">
              <div className="flex justify-between items-start mb-6 pb-6 border-b border-slate-800">
                <div>
                  <h2 className="font-headline-md text-xl font-bold text-white">Precision Scan Report</h2>
                  <p className="text-xs text-slate-400 mt-1">One-time comprehensive funnel audit</p>
                </div>
                <div className="text-right">
                  <span className="font-display-md text-3xl font-bold text-white">$29</span>
                  <span className="block font-label-mono text-[10px] text-slate-500 mt-1">USD</span>
                </div>
              </div>

              <div className="space-y-4 mb-6 text-sm text-slate-400">
                <div className="flex justify-between">
                  <span>Audit Subtotal</span>
                  <span>$29.00</span>
                </div>
                <div className="flex justify-between">
                  <span>Processing Fee</span>
                  <span className="text-secondary font-bold">FREE</span>
                </div>
              </div>

              <div className="flex justify-between items-center pt-6 border-t border-slate-800 font-headline-lg text-2xl text-white font-black">
                <span>Total</span>
                <span className="text-secondary">$29.00</span>
              </div>
            </div>

            {/* Features list */}
            <div className="space-y-4">
              {[
                { title: "4 AI Persona Journeys", desc: "Skeptics, impulse clickers, and value seekers simulated on your page." },
                { title: "Actionable Code Fixes", desc: "Copy-paste code patches to immediately remove trust leaks." },
                { title: "Revenue Recovery Forecast", desc: "Calculate your monthly uplift automatically." }
              ].map((f, i) => (
                <div key={i} className="flex items-start gap-3 text-sm">
                  <span className="material-symbols-outlined text-secondary mt-0.5" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span>
                  <div>
                    <h3 className="font-bold text-white">{f.title}</h3>
                    <p className="text-slate-400 text-xs mt-0.5">{f.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: Payment Action */}
          <div className="lg:col-span-7">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-8 md:p-12 relative overflow-hidden">

              {paymentSuccess ? (
                <div className="flex flex-col items-center justify-center text-center py-12 space-y-6 animate-in zoom-in-95 duration-500">
                  <div className="w-16 h-16 bg-secondary/20 text-secondary border border-secondary/30 flex items-center justify-center text-3xl rounded-full">
                    <span className="material-symbols-outlined text-3xl">done_all</span>
                  </div>
                  <div className="space-y-2">
                    <h2 className="font-headline-lg text-2xl font-bold text-white">Payment Received!</h2>
                    <p className="text-slate-400 text-sm">Your account has been upgraded to Pro. Redirecting to workspace...</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div>
                    <h2 className="font-headline-lg text-2xl font-bold text-white mb-2">Secure Payment via Stripe</h2>
                    <p className="text-slate-400 text-xs">You will be redirected to Stripe's secure checkout page.</p>
                  </div>

                  {formError && (
                    <div className="bg-error/10 border border-error/20 text-error p-4 text-xs font-bold uppercase tracking-wider flex items-center gap-2 rounded-lg">
                      <span className="material-symbols-outlined text-sm">error</span>
                      {formError}
                    </div>
                  )}

                  <div className="pt-4">
                    <button
                      onClick={handleCheckout}
                      disabled={isProcessing || !user?.email}
                      className="w-full bg-secondary hover:bg-secondary-container text-white py-4 font-bold text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition-all active:scale-95 shadow-xl border border-secondary rounded-2xl disabled:opacity-50 disabled:hover:scale-100 disabled:cursor-not-allowed"
                    >
                      {isProcessing ? (
                        <>
                          <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                          </svg>
                          Redirecting to Stripe...
                        </>
                      ) : (
                        <>
                          <span className="material-symbols-outlined text-sm">lock</span>
                          Pay $29.00 USD with Stripe
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-center gap-2 pt-2 text-slate-500 text-[10px] font-label-mono uppercase tracking-wider">
                    <span className="material-symbols-outlined text-sm text-secondary">verified_user</span>
                    <span>7-day no-questions refund guarantee</span>
                  </div>

                  <p className="text-center text-slate-500 text-xs">
                    By purchasing, you agree to our <a href="/legal" className="underline hover:text-secondary">Terms of Service</a> and <a href="/legal" className="underline hover:text-secondary">Privacy Policy</a>.
                  </p>
                </div>
              )}

            </div>
          </div>

        </div>
      </main>

      <Footer />
    </div>
  );
}

export default function Checkout() {
  return (
    <Suspense fallback={<div className="bg-slate-950 min-h-screen flex items-center justify-center">Loading...</div>}>
      <CheckoutContent />
    </Suspense>
  );
}