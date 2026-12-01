import React, { useRef } from 'react';

export default function OtpCodeInput({
  value = '',
  onChange,
  disabled = false,
  autoFocus = false,
  idPrefix = 'b2b-otp'
}) {
  const refs = useRef([]);
  const digits = String(value || '').replace(/\D/g, '').slice(0, 6);
  const slots = Array.from({ length: 6 }, (_, i) => digits[i] || '');

  const focusAt = idx => {
    const target = refs.current[Math.max(0, Math.min(5, idx))];
    if (target) {
      target.focus();
      target.select?.();
    }
  };

  const updateDigits = nextArr => {
    const joined = nextArr.join('').replace(/\D/g, '').slice(0, 6);
    onChange?.(joined);
  };

  const handleChange = (idx, raw) => {
    const clean = String(raw || '').replace(/\D/g, '');
    if (!clean) {
      const next = [...slots];
      next[idx] = '';
      updateDigits(next);
      return;
    }
    const prevDigit = slots[idx] || '';
    if (clean.length === 2 && prevDigit.length === 1 && (clean[0] === prevDigit || clean[1] === prevDigit)) {
      const replacement = clean[0] === prevDigit ? clean[1] : clean[0];
      const next = [...slots];
      next[idx] = replacement;
      updateDigits(next);
      if (idx < 5) focusAt(idx + 1);
      return;
    }
    if (clean.length > 1) {
      const pasted = clean.slice(0, 6);
      const next = Array.from({ length: 6 }, (_, i) => pasted[i] || '');
      updateDigits(next);
      focusAt(Math.min(5, pasted.length));
      return;
    }
    const next = [...slots];
    next[idx] = clean;
    updateDigits(next);
    if (idx < 5) focusAt(idx + 1);
  };

  const handleKeyDown = (idx, e) => {
    if (e.key === 'Backspace') {
      if (slots[idx]) {
        const next = [...slots];
        next[idx] = '';
        updateDigits(next);
      } else if (idx > 0) {
        e.preventDefault();
        const next = [...slots];
        next[idx - 1] = '';
        updateDigits(next);
        focusAt(idx - 1);
      }
    } else if (e.key === 'Delete') {
      if (slots[idx]) {
        e.preventDefault();
        const next = [...slots];
        next[idx] = '';
        updateDigits(next);
      }
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault();
      focusAt(idx - 1);
    } else if (e.key === 'ArrowRight' && idx < 5) {
      e.preventDefault();
      focusAt(idx + 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      focusAt(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      focusAt(5);
    }
  };

  const handlePaste = (idx, e) => {
    const pasted = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    if (pasted.length >= 2 || idx === 0) {
      const next = Array.from({ length: 6 }, (_, i) => pasted[i] || '');
      updateDigits(next);
      focusAt(Math.min(5, pasted.length - 1));
      return;
    }
    const next = [...slots];
    next[idx] = pasted[0];
    updateDigits(next);
    if (idx < 5) focusAt(idx + 1);
  };

  return (
    <div className="b2b-otp-grid" role="group" aria-label="Código de verificação de 6 dígitos">
      {slots.map((digit, idx) => (
        <input
          key={idx}
          ref={el => { refs.current[idx] = el; }}
          id={`${idPrefix}-${idx}`}
          name={idx === 0 ? 'otp-code' : undefined}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          disabled={disabled}
          autoFocus={autoFocus && idx === 0}
          aria-label={`Dígito ${idx + 1} de 6`}
          className={'b2b-otp-box' + (digit ? ' filled' : '')}
          value={digit}
          onChange={e => handleChange(idx, e.target.value)}
          onKeyDown={e => handleKeyDown(idx, e)}
          onPaste={e => handlePaste(idx, e)}
          onFocus={e => e.target.select?.()}
        />
      ))}
    </div>
  );
}
