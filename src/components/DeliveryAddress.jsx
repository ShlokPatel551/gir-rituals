import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext";
import "./DeliveryAddress.css";

const FIELDS = [
  { key: "street",  label: "Street",   autoComplete: "street-address" },
  { key: "city",    label: "City",     autoComplete: "address-level2" },
  { key: "state",   label: "State",    autoComplete: "address-level1" },
  { key: "pinCode", label: "PIN code", autoComplete: "postal-code", inputMode: "numeric", pattern: "[0-9]{6}", title: "6 digits" },
];

/**
 * The customer's delivery address inside another form. Call save() before using it:
 * it stores the address only if the customer has just typed one.
 */
function useDeliveryAddress() {
  const { user, updateProfile, refreshProfile } = useApp();
  const [editing, setEditing] = useState(false);
  const [draft,   setDraft]   = useState({});

  // The address may have been saved in another tab or on another device
  useEffect(() => {
    refreshProfile();
    window.addEventListener("focus", refreshProfile);
    return () => window.removeEventListener("focus", refreshProfile);
  }, [refreshProfile]);

  const saved    = user.deliveryAddress; // undefined until the profile has loaded
  const showForm = editing || (!!saved && !saved.street);
  const base     = saved?.street ? saved : user.billingAddress;
  const form     = Object.fromEntries(FIELDS.map(f => [f.key, draft[f.key] ?? base?.[f.key] ?? ""]));

  const save = async () => {
    if (!showForm) return;
    await updateProfile({ deliveryAddress: form });
    setEditing(false);
    setDraft({});
  };

  return {
    saved, showForm, form, save,
    fromBilling: !saved?.street && !!base?.street,
    edit:   () => setEditing(true),
    cancel: editing && saved?.street ? () => { setEditing(false); setDraft({}); } : null,
    set:    (key, value) => setDraft(d => ({ ...d, [key]: value })),
  };
}

function DeliveryAddress({ address }) {
  const { saved, showForm, form, fromBilling, edit, cancel, set } = address;
  if (!showForm) {
    return (
      <div className="da-saved">
        <span className="material-symbols-outlined" aria-hidden="true">location_on</span>
        <p>{saved ? <>Delivering to <strong>{[saved.street, saved.city, saved.pinCode].filter(Boolean).join(", ")}</strong></> : "Loading your address…"}</p>
        {saved && <button type="button" className="da-link" onClick={edit}>Change</button>}
      </div>
    );
  }
  return (
    <fieldset className="da-form">
      <legend>Delivery address</legend>
      {fromBilling && <p className="da-note">Filled in from your billing address. Change it if we should deliver somewhere else.</p>}
      <div className="da-grid">
        {FIELDS.map(({ key, label, ...input }) => (
          <label key={key} className={`da-field da-${key}`}>
            {label}
            <input required maxLength={200} {...input} value={form[key]} onChange={e => set(key, e.target.value)} />
          </label>
        ))}
      </div>
      {cancel && <button type="button" className="da-link" onClick={cancel}>Keep saved address</button>}
    </fieldset>
  );
}

export { DeliveryAddress, useDeliveryAddress };
