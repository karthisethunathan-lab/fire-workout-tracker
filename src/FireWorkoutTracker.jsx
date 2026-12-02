import React, { useState, useEffect, useMemo, useRef } from 'react';
import confetti from 'canvas-confetti';
import { WORKOUT_DATABASE, MUSCLE_ICONS, sortMuscleGroups, DEFAULT_WEEKLY_SPLIT } from './workoutDatabase';
import './FireWorkoutTracker.css';

const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function safeParseStorage(key, fallback) {
  try {
    const saved = localStorage.getItem(key);
    return saved !== null ? JSON.parse(saved) : fallback;
  } catch {
    return fallback;
  }
}

function formatLocalYMD(date) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function parseLocalYMD(ymdStr) {
  if (!ymdStr || typeof ymdStr !== 'string') return null;
  const parts = ymdStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function addDaysYMD(ymdStr, deltaDays) {
  const date = parseLocalYMD(ymdStr);
  if (!date) return ymdStr;
  date.setDate(date.getDate() + deltaDays);
  return formatLocalYMD(date);
}

function getLocalDateStringYMD(targetDayName) {
  const now = new Date();
  const currentDayIdx = (now.getDay() + 6) % 7; // Monday = 0, Sunday = 6
  const targetIdx = DAYS_OF_WEEK.indexOf(targetDayName);
  const diff = targetIdx - currentDayIdx;

  const targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  return formatLocalYMD(targetDate);
}

function formatDateLabelFromYMD(ymdStr) {
  const date = parseLocalYMD(ymdStr);
  if (!date) return ymdStr || '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function upsertWorkoutHistory(prev, dateStr, day, updater) {
  const idx = prev.findIndex(h => h.date === dateStr);
  const existing = idx >= 0 ? prev[idx] : null;
  const baseItem = existing
    ? { ...existing }
    : {
        id: `${dateStr}-${day}`,
        date: dateStr,
        dateLabel: formatDateLabelFromYMD(dateStr),
        day
      };

  const updatedItem = updater(baseItem);
  if (idx >= 0) {
    const nextHistory = [...prev];
    nextHistory[idx] = updatedItem;
    return nextHistory;
  }
  return [...prev, updatedItem];
}

export default function FireWorkoutTracker() {
  // Theme State
  const [isDarkMode, setIsDarkMode] = useState(() => safeParseStorage('fwt_dark_mode', true));

  // Schedule & History State
  const [workoutSchedule, setWorkoutSchedule] = useState(() => safeParseStorage('fwt_schedule', DEFAULT_WEEKLY_SPLIT));
  const [workoutHistory, setWorkoutHistory] = useState(() => safeParseStorage('fwt_history', []));

  // Active UI Navigation
  const [expandedDays, setExpandedDays] = useState(() => {
    const todayIndex = (new Date().getDay() + 6) % 7;
    return { [DAYS_OF_WEEK[todayIndex]]: true };
  });
  const [cardViewMode, setCardViewMode] = useState({});
  const [cardDatePointer, setCardDatePointer] = useState(() => {
    const dates = {};
    DAYS_OF_WEEK.forEach(d => {
      dates[d] = getLocalDateStringYMD(d);
    });
    return dates;
  });
  const [expandedWorkoutsDropdown, setExpandedWorkoutsDropdown] = useState(null);

  // Edit Workout Modal State
  const [workoutModal, setWorkoutModal] = useState({
    show: false,
    day: 'Monday',
    selectedMuscles: [],
    selectedWorkouts: {}
  });

  // Quick Rest Timer State
  const [restTimerSeconds, setRestTimerSeconds] = useState(null);
  const [isTimerRunning, setIsTimerRunning] = useState(false);

  // Touch Swipe Ref (avoids re-renders on touchmove and handles vertical scroll filtering)
  const touchRef = useRef({ startX: null, startY: null, endX: null, endY: null });

  // Save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('fwt_dark_mode', JSON.stringify(isDarkMode));
    } catch {
      // ignore storage quota/privacy errors
    }
    document.body.className = isDarkMode ? 'theme-dark' : 'theme-light';
  }, [isDarkMode]);

  useEffect(() => {
    try {
      localStorage.setItem('fwt_schedule', JSON.stringify(workoutSchedule));
    } catch {
      // ignore storage quota/privacy errors
    }
  }, [workoutSchedule]);

  useEffect(() => {
    try {
      localStorage.setItem('fwt_history', JSON.stringify(workoutHistory));
    } catch {
      // ignore storage quota/privacy errors
    }
  }, [workoutHistory]);

  // Modal Escape key & body scroll lock
  useEffect(() => {
    if (!workoutModal.show) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setWorkoutModal(prev => ({ ...prev, show: false }));
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [workoutModal.show]);

  // Timer Tick (single stable interval while running)
  useEffect(() => {
    if (!isTimerRunning) return undefined;

    const interval = setInterval(() => {
      setRestTimerSeconds(prev => {
        if (prev === null || prev <= 1) return 0;
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isTimerRunning]);

  // Timer Completion Audio Alert
  useEffect(() => {
    if (!isTimerRunning || restTimerSeconds !== 0) return;

    setIsTimerRunning(false);
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const audioCtx = new AudioCtx();
      const osc = audioCtx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, audioCtx.currentTime);
      osc.connect(audioCtx.destination);
      osc.onended = () => {
        audioCtx.close().catch(() => {});
      };
      osc.start();
      osc.stop(audioCtx.currentTime + 0.3);
    } catch {
      // audio fallback
    }
  }, [isTimerRunning, restTimerSeconds]);

  // Overall Stats (only completed sessions count toward volume & cardio)
  const stats = useMemo(() => {
    let plannedCount = 0;
    DAYS_OF_WEEK.forEach(d => {
      const muscles = Object.keys(workoutSchedule[d] || {});
      if (muscles.length > 0) plannedCount++;
    });

    const currentWeekDates = DAYS_OF_WEEK.map(d => getLocalDateStringYMD(d));
    const finishedThisWeek = workoutHistory.filter(h => currentWeekDates.includes(h.date) && h.isFinished).length;

    let totalVolumeKg = 0;
    let totalCardioMins = 0;

    workoutHistory.forEach(h => {
      if (!h.isFinished || !h.workouts) return;
      Object.keys(h.workouts).forEach(m => {
        const exercises = h.workouts[m] || [];
        exercises.forEach(ex => {
          (ex.sets || []).forEach(s => {
            if (s.weight && s.reps) {
              totalVolumeKg += Math.max(0, Number(s.weight) || 0) * Math.max(0, Number(s.reps) || 0);
            }
            if (s.time) {
              totalCardioMins += Math.max(0, Number(s.time) || 0);
            }
          });
        });
      });
    });

    return {
      plannedCount,
      finishedThisWeek,
      totalVolumeKg: Math.round(totalVolumeKg),
      totalCardioMins
    };
  }, [workoutSchedule, workoutHistory]);

  // Modal Handlers
  const buildModalSelectionForDay = (targetDay) => {
    const existingForDay = workoutSchedule[targetDay] || {};
    const muscles = Object.keys(existingForDay);
    const selectedWorkoutsNames = {};
    muscles.forEach(muscle => {
      const list = existingForDay[muscle] || [];
      selectedWorkoutsNames[muscle] = list.map(e => (typeof e === 'string' ? e : e.name));
    });
    return { muscles, selectedWorkoutsNames };
  };

  const handleModalDayChange = (newDay) => {
    const { muscles, selectedWorkoutsNames } = buildModalSelectionForDay(newDay);
    setWorkoutModal(prev => ({
      ...prev,
      day: newDay,
      selectedMuscles: muscles,
      selectedWorkouts: selectedWorkoutsNames
    }));
    setExpandedWorkoutsDropdown(null);
  };

  const handleOpenWorkoutModal = (day = 'Monday') => {
    const { muscles, selectedWorkoutsNames } = buildModalSelectionForDay(day);
    setWorkoutModal({
      show: true,
      day,
      selectedMuscles: muscles,
      selectedWorkouts: selectedWorkoutsNames
    });
    setExpandedWorkoutsDropdown(null);
  };

  const handleToggleWorkout = (muscle, exercise, checked) => {
    setWorkoutModal(prev => {
      const prevSelected = prev.selectedWorkouts[muscle] || [];
      const nextSelected = checked
        ? (prevSelected.includes(exercise) ? prevSelected : [...prevSelected, exercise])
        : prevSelected.filter(ex => ex !== exercise);
      return {
        ...prev,
        selectedWorkouts: {
          ...prev.selectedWorkouts,
          [muscle]: nextSelected
        }
      };
    });
  };

  const handleSaveWorkouts = () => {
    const day = workoutModal.day;
    const dayData = {};
    workoutModal.selectedMuscles.forEach(muscle => {
      const exercises = workoutModal.selectedWorkouts[muscle] || [];
      if (exercises.length > 0) {
        dayData[muscle] = exercises.map(ex => {
          const exName = typeof ex === 'string' ? ex : ex.name;
          const existingList = workoutSchedule[day]?.[muscle] || [];
          const existingEx = existingList.find(e => (typeof e === 'string' ? e : e.name) === exName);

          if (existingEx && typeof existingEx === 'object') {
            return existingEx;
          }
          return {
            name: exName,
            setsCount: 3,
            sets: Array.from({ length: 3 }, () => (muscle === 'Cardio' ? { time: '' } : { weight: '', reps: '' }))
          };
        });
      }
    });

    setWorkoutSchedule(prev => ({
      ...prev,
      [day]: dayData
    }));

    // Keep an unfinished current-week session log synchronized with the edited split
    const currentWeekYMD = getLocalDateStringYMD(day);
    setWorkoutHistory(prev => {
      const idx = prev.findIndex(h => h.date === currentWeekYMD);
      if (idx < 0 || prev[idx].isFinished) return prev;

      if (Object.keys(dayData).length === 0) {
        return prev.filter((_, i) => i !== idx);
      }

      const prevWorkouts = prev[idx].workouts || {};
      const syncedWorkouts = {};
      Object.keys(dayData).forEach(muscle => {
        const loggedList = prevWorkouts[muscle] || [];
        syncedWorkouts[muscle] = dayData[muscle].map(scheduledEx => {
          const loggedEx = loggedList.find(e => (typeof e === 'string' ? e : e.name) === scheduledEx.name);
          return loggedEx && typeof loggedEx === 'object' ? loggedEx : scheduledEx;
        });
      });

      const nextHistory = [...prev];
      nextHistory[idx] = {
        ...prev[idx],
        workouts: syncedWorkouts,
        loggedAt: new Date().toISOString()
      };
      return nextHistory;
    });

    setWorkoutModal(prev => ({ ...prev, show: false }));
  };

  const handleClearWorkoutsForDay = (day) => {
    if (window.confirm(`Are you sure you want to clear all workouts for ${day}?`)) {
      setWorkoutSchedule(prev => ({
        ...prev,
        [day]: {}
      }));

      const currentWeekYMD = getLocalDateStringYMD(day);
      setWorkoutHistory(prev => prev.filter(h => !(h.date === currentWeekYMD && !h.isFinished)));
    }
  };

  const resolveCardWorkouts = (day, dateStr) => {
    const currentDateStr = dateStr || cardDatePointer[day] || getLocalDateStringYMD(day);
    const sessionLog = workoutHistory.find(h => h.date === currentDateStr);

    if (sessionLog && sessionLog.workouts) {
      return sessionLog.workouts;
    }

    const scheduledData = workoutSchedule[day] || {};
    const resolvedData = {};
    Object.keys(scheduledData).forEach(muscle => {
      resolvedData[muscle] = (scheduledData[muscle] || []).map(ex => {
        if (typeof ex === 'string') {
          return { name: ex, setsCount: 0, sets: [] };
        }
        return ex;
      });
    });
    return resolvedData;
  };

  const handleWorkoutTabClick = (day, mode) => {
    const currentWeekYMD = getLocalDateStringYMD(day);
    if (mode === 'current') {
      setCardViewMode(prev => ({ ...prev, [day]: 'current' }));
      setCardDatePointer(prev => ({ ...prev, [day]: currentWeekYMD }));
    } else if (mode === 'previous') {
      setCardViewMode(prev => ({ ...prev, [day]: 'previous' }));
      setCardDatePointer(prev => {
        const currentPointer = prev[day];
        if (!currentPointer || currentPointer >= currentWeekYMD) {
          return { ...prev, [day]: addDaysYMD(currentWeekYMD, -7) };
        }
        return prev;
      });
    }
  };

  const handleNavigateCardDate = (day, direction, fromDateStr) => {
    const maxDateStr = getLocalDateStringYMD(day);
    const currentDateStr = fromDateStr || cardDatePointer[day] || maxDateStr;

    let nextDateStr = currentDateStr;
    if (direction === 'backward') {
      nextDateStr = addDaysYMD(currentDateStr, -7);
    } else if (direction === 'forward') {
      if (currentDateStr >= maxDateStr) return;
      const candidate = addDaysYMD(currentDateStr, 7);
      nextDateStr = candidate > maxDateStr ? maxDateStr : candidate;
    }

    setCardDatePointer(prev => ({ ...prev, [day]: nextDateStr }));
    setCardViewMode(prev => ({
      ...prev,
      [day]: nextDateStr >= maxDateStr ? 'current' : 'previous'
    }));
  };

  const cloneResolvedWorkouts = (day, dateStr) => {
    const resolved = resolveCardWorkouts(day, dateStr);
    const cloned = {};
    Object.keys(resolved).forEach(m => {
      cloned[m] = resolved[m].map(ex => ({
        ...ex,
        sets: (ex.sets || []).map(s => ({ ...s }))
      }));
    });
    return cloned;
  };

  const handleCardSetCountChange = (day, muscle, exIndex, count, targetDateStr) => {
    const currentDateStr = targetDateStr || cardDatePointer[day] || getLocalDateStringYMD(day);
    const nextWorkouts = cloneResolvedWorkouts(day, currentDateStr);

    const exercises = nextWorkouts[muscle] || [];
    const exObj = exercises[exIndex];
    if (!exObj) return;

    exObj.setsCount = count;
    const nextSets = [...(exObj.sets || [])];
    const isCardio = muscle.toLowerCase() === 'cardio';
    while (nextSets.length < count) {
      nextSets.push(isCardio ? { time: '' } : { weight: '', reps: '' });
    }
    if (nextSets.length > count) {
      nextSets.splice(count);
    }
    exObj.sets = nextSets;

    setWorkoutHistory(prev =>
      upsertWorkoutHistory(prev, currentDateStr, day, base => ({
        ...base,
        workouts: nextWorkouts,
        loggedAt: new Date().toISOString()
      }))
    );
  };

  const handleCardSetLogChange = (day, muscle, exIndex, setIdx, field, rawValue, targetDateStr) => {
    let value = rawValue;
    if (value !== '') {
      const parsed = Number(value);
      if (!Number.isNaN(parsed) && parsed < 0) {
        value = '0';
      }
    }

    const currentDateStr = targetDateStr || cardDatePointer[day] || getLocalDateStringYMD(day);
    const nextWorkouts = cloneResolvedWorkouts(day, currentDateStr);

    const exercises = nextWorkouts[muscle] || [];
    const exObj = exercises[exIndex];
    if (!exObj) return;

    const nextSets = [...(exObj.sets || [])];
    nextSets[setIdx] = { ...nextSets[setIdx], [field]: value };
    exObj.sets = nextSets;

    setWorkoutHistory(prev =>
      upsertWorkoutHistory(prev, currentDateStr, day, base => ({
        ...base,
        workouts: nextWorkouts,
        loggedAt: new Date().toISOString()
      }))
    );
  };

  const handleFinishWorkoutSession = (day, targetDateStr) => {
    const currentDateStr = targetDateStr || cardDatePointer[day] || getLocalDateStringYMD(day);
    const resolvedWorkouts = cloneResolvedWorkouts(day, currentDateStr);

    setWorkoutHistory(prev =>
      upsertWorkoutHistory(prev, currentDateStr, day, base => ({
        ...base,
        workouts: resolvedWorkouts,
        isFinished: true,
        finishedAt: new Date().toISOString()
      }))
    );

    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 }
    });
  };

  const handleUnlockWorkoutSession = (day, dateStr) => {
    const currentDateStr = dateStr || cardDatePointer[day] || getLocalDateStringYMD(day);
    setWorkoutHistory(prev => {
      const idx = prev.findIndex(h => h.date === currentDateStr);
      if (idx >= 0) {
        const nextHistory = [...prev];
        nextHistory[idx] = { ...nextHistory[idx], isFinished: false };
        return nextHistory;
      }
      return prev;
    });
  };

  const handleTouchStart = (e) => {
    const touch = e.targetTouches[0];
    if (!touch) return;
    touchRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      endX: null,
      endY: null
    };
  };

  const handleTouchMove = (e) => {
    const touch = e.targetTouches[0];
    if (!touch) return;
    touchRef.current.endX = touch.clientX;
    touchRef.current.endY = touch.clientY;
  };

  const handleTouchEnd = (day) => {
    const { startX, startY, endX, endY } = touchRef.current;
    touchRef.current = { startX: null, startY: null, endX: null, endY: null };

    if (!expandedDays[day]) return;
    if (startX === null || endX === null || startY === null || endY === null) return;

    const diffX = startX - endX;
    const diffY = startY - endY;
    const threshold = 50;

    if (Math.abs(diffX) > threshold && Math.abs(diffX) > Math.abs(diffY) * 1.5) {
      if (diffX > 0) {
        handleNavigateCardDate(day, 'forward');
      } else {
        handleNavigateCardDate(day, 'backward');
      }
    }
  };

  const startRestTimer = (seconds) => {
    setRestTimerSeconds(seconds);
    setIsTimerRunning(true);
  };

  const formatTimer = (secs) => {
    if (secs === null) return '00:00';
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const renderPaneWorkouts = (day, targetDateStr, showPlanRestButton) => {
    const sessionLog = workoutHistory.find(h => h.date === targetDateStr);
    const isFinished = !!(sessionLog && sessionLog.isFinished);
    const resolvedWorkouts = resolveCardWorkouts(day, targetDateStr);
    const resolvedMuscles = sortMuscleGroups(Object.keys(resolvedWorkouts));
    const hasResolvedWorkouts = resolvedMuscles.length > 0;

    return (
      <>
        {isFinished && (
          <button
            type="button"
            onClick={() => handleUnlockWorkoutSession(day, targetDateStr)}
            className="fwt-btn-unlock"
          >
            🔓 Unlock Session
          </button>
        )}

        {hasResolvedWorkouts ? (
          <div className="fwt-exercises-list">
            {resolvedMuscles.map(muscle => {
              const isCardio = muscle.toLowerCase() === 'cardio';
              return (
                <div key={muscle} className="fwt-muscle-group-block">
                  <h4 className="fwt-muscle-group-heading">
                    <span>{MUSCLE_ICONS[muscle] || '💪'}</span>
                    <span>{muscle}</span>
                  </h4>
                  <div className="fwt-exercise-items-stack">
                    {(resolvedWorkouts[muscle] || []).map((ex, exIndex) => {
                      const exObj = typeof ex === 'string' ? { name: ex, setsCount: 0, sets: [] } : ex;
                      return (
                        <div key={`${exObj.name}-${exIndex}`} className="fwt-exercise-row-card">
                          <div className="fwt-exercise-row-top">
                            <span className="fwt-exercise-name">{exObj.name}</span>
                            <select
                              value={exObj.setsCount || 0}
                              disabled={isFinished}
                              onChange={(e) => handleCardSetCountChange(day, muscle, exIndex, Number(e.target.value), targetDateStr)}
                              className="fwt-sets-select"
                              aria-label={`Sets for ${exObj.name}`}
                            >
                              <option value={0}>0 Sets</option>
                              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => (
                                <option key={n} value={n}>{`${n} ${n === 1 ? 'Set' : 'Sets'}`}</option>
                              ))}
                            </select>
                          </div>

                          {exObj.setsCount > 0 && (
                            <div className="fwt-sets-table">
                              {Array.from({ length: exObj.setsCount }).map((_, setIdx) => {
                                const setLog = exObj.sets?.[setIdx] || {};
                                if (isCardio) {
                                  return (
                                    <div key={setIdx} className="fwt-set-entry-line">
                                      <span className="fwt-set-number-tag">Set {setIdx + 1}</span>
                                      <div className="fwt-input-unit-wrapper">
                                        <input
                                          type="number"
                                          min="0"
                                          step="any"
                                          placeholder="0"
                                          value={setLog.time ?? ''}
                                          disabled={isFinished}
                                          onChange={(e) => handleCardSetLogChange(day, muscle, exIndex, setIdx, 'time', e.target.value, targetDateStr)}
                                          className="fwt-set-input"
                                          aria-label={`${exObj.name} set ${setIdx + 1} minutes`}
                                        />
                                        <span className="fwt-unit-label">mins</span>
                                      </div>
                                    </div>
                                  );
                                }
                                return (
                                  <div key={setIdx} className="fwt-set-entry-line">
                                    <span className="fwt-set-number-tag">Set {setIdx + 1}</span>
                                    <div className="fwt-input-unit-wrapper">
                                      <input
                                        type="number"
                                        min="0"
                                        step="any"
                                        placeholder="0"
                                        value={setLog.weight ?? ''}
                                        disabled={isFinished}
                                        onChange={(e) => handleCardSetLogChange(day, muscle, exIndex, setIdx, 'weight', e.target.value, targetDateStr)}
                                        className="fwt-set-input"
                                        aria-label={`${exObj.name} set ${setIdx + 1} weight kg`}
                                      />
                                      <span className="fwt-unit-label">kg</span>
                                    </div>
                                    <div className="fwt-input-unit-wrapper">
                                      <input
                                        type="number"
                                        min="0"
                                        step="1"
                                        placeholder="0"
                                        value={setLog.reps ?? ''}
                                        disabled={isFinished}
                                        onChange={(e) => handleCardSetLogChange(day, muscle, exIndex, setIdx, 'reps', e.target.value, targetDateStr)}
                                        className="fwt-set-input"
                                        aria-label={`${exObj.name} set ${setIdx + 1} reps`}
                                      />
                                      <span className="fwt-unit-label">reps</span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {!isFinished && (
              <button
                type="button"
                onClick={() => handleFinishWorkoutSession(day, targetDateStr)}
                className="fwt-btn-finish"
              >
                🏁 Finish Workout Session
              </button>
            )}
          </div>
        ) : (
          <div className="fwt-rest-day-box">
            <span className="fwt-rest-icon">💤</span>
            <p className="fwt-rest-text">Rest Day</p>
            {showPlanRestButton && (
              <button
                type="button"
                className="fwt-btn-plan-day"
                onClick={() => handleOpenWorkoutModal(day)}
              >
                Plan Workout for {day}
              </button>
            )}
          </div>
        )}
      </>
    );
  };

  const todayIndex = (new Date().getDay() + 6) % 7;

  return (
    <div className={`fwt-app-wrapper ${isDarkMode ? 'dark-mode' : 'light-mode'}`}>
      {/* Header Bar */}
      <header className="fwt-header">
        <div className="fwt-header-left">
          <div className="fwt-logo-badge">🔥</div>
          <div>
            <h1 className="fwt-title">Fire Workout Tracker</h1>
            <p className="fwt-subtitle">Weekly Splits • Progressive Overload • Bodybuilding & Cardio</p>
          </div>
        </div>

        <div className="fwt-header-right">
          {/* Quick Rest Timer Bar */}
          <div className="fwt-rest-timer-box">
            <span className="fwt-timer-label">⏱️ Rest Timer</span>
            <div className="fwt-timer-buttons">
              <button
                type="button"
                className="fwt-btn-timer"
                onClick={() => startRestTimer(60)}
              >
                60s
              </button>
              <button
                type="button"
                className="fwt-btn-timer"
                onClick={() => startRestTimer(90)}
              >
                90s
              </button>
              <button
                type="button"
                className="fwt-btn-timer"
                onClick={() => startRestTimer(120)}
              >
                2m
              </button>
              {restTimerSeconds !== null && (
                <div className={`fwt-timer-display ${isTimerRunning ? 'running' : 'ended'}`}>
                  {formatTimer(restTimerSeconds)}
                  <button
                    type="button"
                    className="fwt-btn-timer-clear"
                    aria-label="Clear rest timer"
                    onClick={() => {
                      setIsTimerRunning(false);
                      setRestTimerSeconds(null);
                    }}
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            className="fwt-theme-toggle-btn"
            onClick={() => setIsDarkMode(!isDarkMode)}
            title="Toggle Dark / Light Theme"
          >
            {isDarkMode ? '☀️ Light' : '🌙 Dark'}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="fwt-main">
        {/* Analytics & Stats Bar */}
        <section className="fwt-stats-bar">
          <div className="fwt-stat-card">
            <div className="fwt-stat-icon">📅</div>
            <div>
              <div className="fwt-stat-value">{stats.plannedCount} / 7</div>
              <div className="fwt-stat-label">Days Planned</div>
            </div>
          </div>
          <div className="fwt-stat-card">
            <div className="fwt-stat-icon">✅</div>
            <div>
              <div className="fwt-stat-value">{stats.finishedThisWeek} Done</div>
              <div className="fwt-stat-label">This Week&apos;s Sessions</div>
            </div>
          </div>
          <div className="fwt-stat-card">
            <div className="fwt-stat-icon">⚖️</div>
            <div>
              <div className="fwt-stat-value">{stats.totalVolumeKg.toLocaleString()} kg</div>
              <div className="fwt-stat-label">Total Volume Lifted (All-Time)</div>
            </div>
          </div>
          <div className="fwt-stat-card">
            <div className="fwt-stat-icon">🏃</div>
            <div>
              <div className="fwt-stat-value">{stats.totalCardioMins} mins</div>
              <div className="fwt-stat-label">Cardio Completed (All-Time)</div>
            </div>
          </div>
        </section>

        {/* Days Grid */}
        <section className="fwt-days-grid">
          {DAYS_OF_WEEK.map(day => {
            const dayData = workoutSchedule[day] || {};
            const muscleGroups = sortMuscleGroups(Object.keys(dayData));
            const hasWorkouts = muscleGroups.length > 0;

            const currentWeekYMD = getLocalDateStringYMD(day);
            const dateStr = formatDateLabelFromYMD(currentWeekYMD);
            const isDayToday = DAYS_OF_WEEK[todayIndex] === day;
            const isExpanded = !!expandedDays[day];
            const currentMode = cardViewMode[day] || 'current';

            const defaultPrevYMD = addDaysYMD(currentWeekYMD, -7);
            const pointer = cardDatePointer[day];
            const prevDateStr = pointer && pointer < currentWeekYMD ? pointer : defaultPrevYMD;

            return (
              <div
                key={day}
                className={`fwt-day-card ${hasWorkouts ? 'has-workouts' : 'rest-day'} ${isExpanded ? 'expanded' : 'collapsed'} ${isDayToday ? 'today-highlight' : ''}`}
                onClick={() => {
                  setExpandedDays(prev => ({ ...prev, [day]: !prev[day] }));
                }}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={() => handleTouchEnd(day)}
              >
                {/* Header */}
                <div className="fwt-day-card-header" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="fwt-day-card-header-clickable"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedDays(prev => ({ ...prev, [day]: !prev[day] }))}
                  >
                    <h3 className="fwt-day-title">
                      <span>{day}</span>
                      {dateStr && <span className="fwt-date-badge">{dateStr}</span>}
                      {isDayToday && <span className="fwt-today-pill">Today</span>}
                    </h3>
                  </button>

                  <div className="fwt-day-actions">
                    <button
                      type="button"
                      className="fwt-icon-action-btn"
                      title="Edit split for this day"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenWorkoutModal(day);
                      }}
                    >
                      ✏️ Edit
                    </button>
                    {hasWorkouts && (
                      <button
                        type="button"
                        className="fwt-icon-action-btn delete"
                        title="Clear workouts for this day"
                        aria-label={`Clear workouts for ${day}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleClearWorkoutsForDay(day);
                        }}
                      >
                        🗑️
                      </button>
                    )}
                  </div>
                </div>

                {/* Body */}
                <div className="fwt-day-card-body" onClick={(e) => e.stopPropagation()}>
                  {isExpanded ? (
                    <>
                      {/* Week Switcher Tabs */}
                      <div className="fwt-week-tabs">
                        <button
                          type="button"
                          className={`fwt-tab-btn ${currentMode === 'previous' ? 'active' : ''}`}
                          onClick={() => handleWorkoutTabClick(day, 'previous')}
                        >
                          Previous {day}
                        </button>
                        <button
                          type="button"
                          className={`fwt-tab-btn ${currentMode === 'current' ? 'active' : ''}`}
                          onClick={() => handleWorkoutTabClick(day, 'current')}
                        >
                          Current
                        </button>
                      </div>

                      {/* Slider Container */}
                      <div className="fwt-slider-viewport">
                        <div
                          className="fwt-slider-track"
                          style={{
                            transform: currentMode === 'current' ? 'translateX(-50%)' : 'translateX(0)'
                          }}
                        >
                          {/* Pane 1: Previous Week */}
                          <div className="fwt-card-pane" aria-hidden={currentMode !== 'previous'}>
                            <div className="fwt-pane-date-nav">
                              <button
                                type="button"
                                onClick={() => handleNavigateCardDate(day, 'backward', prevDateStr)}
                                className="fwt-nav-date-btn"
                              >
                                ◀ Prev Week
                              </button>
                              <span className="fwt-nav-date-label">
                                📅 {formatDateLabelFromYMD(prevDateStr)}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleNavigateCardDate(day, 'forward', prevDateStr)}
                                className="fwt-nav-date-btn"
                                disabled={prevDateStr >= currentWeekYMD}
                              >
                                Next Week ▶
                              </button>
                            </div>

                            {renderPaneWorkouts(day, prevDateStr, false)}
                          </div>

                          {/* Pane 2: Current Week */}
                          <div className="fwt-card-pane" aria-hidden={currentMode !== 'current'}>
                            {renderPaneWorkouts(day, currentWeekYMD, true)}
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    /* Collapsed Badges */
                    <div className="fwt-collapsed-badges-row">
                      {hasWorkouts ? (
                        muscleGroups.map(muscle => (
                          <span key={muscle} className="fwt-muscle-pill">
                            {MUSCLE_ICONS[muscle] || '💪'} {muscle.split(' ')[0]}
                          </span>
                        ))
                      ) : (
                        <span className="fwt-rest-pill">💤 Rest Day</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      </main>

      {/* Edit Workout Modal */}
      {workoutModal.show && (
        <div
          className="fwt-modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setWorkoutModal(prev => ({ ...prev, show: false }));
            }
          }}
        >
          <div
            className="fwt-modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="fwt-modal-title"
          >
            <div className="fwt-modal-header">
              <h3 id="fwt-modal-title">🏋️ Add / Edit Workouts</h3>
              <button
                type="button"
                className="fwt-btn-modal-close"
                aria-label="Close modal"
                onClick={() => setWorkoutModal(prev => ({ ...prev, show: false }))}
              >
                ✕
              </button>
            </div>

            <div className="fwt-modal-body">
              {/* Day Selector */}
              <div className="fwt-modal-group">
                <label htmlFor="fwt-modal-day-select" className="fwt-modal-label">Select Day of the Week</label>
                <select
                  id="fwt-modal-day-select"
                  value={workoutModal.day}
                  onChange={(e) => handleModalDayChange(e.target.value)}
                  className="fwt-modal-select"
                >
                  {DAYS_OF_WEEK.map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              {/* Muscle Group Buttons */}
              <div className="fwt-modal-group">
                <label className="fwt-modal-label">Select Muscle Groups</label>
                <div className="fwt-muscle-tags-wrap">
                  {Object.keys(WORKOUT_DATABASE).map(muscle => {
                    const isSelected = workoutModal.selectedMuscles.includes(muscle);
                    return (
                      <button
                        key={muscle}
                        type="button"
                        className={`fwt-muscle-tag ${isSelected ? 'selected' : ''}`}
                        aria-pressed={isSelected}
                        onClick={() => {
                          setWorkoutModal(prev => {
                            const nextMuscles = isSelected
                              ? prev.selectedMuscles.filter(m => m !== muscle)
                              : [...prev.selectedMuscles, muscle];
                            return {
                              ...prev,
                              selectedMuscles: nextMuscles,
                              selectedWorkouts: {
                                ...prev.selectedWorkouts,
                                [muscle]: prev.selectedWorkouts[muscle] || []
                              }
                            };
                          });
                        }}
                      >
                        {MUSCLE_ICONS[muscle] || '💪'} {muscle}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Exercise Selector */}
              {workoutModal.selectedMuscles.length > 0 && (
                <div className="fwt-modal-group">
                  <label className="fwt-modal-label">Select Exercises for Each Muscle Group</label>
                  <div className="fwt-modal-exercises-accordion">
                    {workoutModal.selectedMuscles.map(muscle => {
                      const isExpanded = expandedWorkoutsDropdown === muscle;
                      const selectedCount = (workoutModal.selectedWorkouts[muscle] || []).length;

                      return (
                        <div key={muscle} className="fwt-accordion-item">
                          <button
                            type="button"
                            className="fwt-accordion-header"
                            aria-expanded={isExpanded}
                            onClick={() => setExpandedWorkoutsDropdown(isExpanded ? null : muscle)}
                          >
                            <span className="fwt-accordion-title">
                              {MUSCLE_ICONS[muscle] || '💪'} {muscle}
                            </span>
                            <span className="fwt-accordion-right">
                              <span className="fwt-count-chip">{selectedCount} selected</span>
                              <span className="fwt-chevron">{isExpanded ? '▲' : '▼'}</span>
                            </span>
                          </button>

                          {isExpanded && (
                            <div className="fwt-accordion-content">
                              {Object.keys(WORKOUT_DATABASE[muscle]).map(subcat => (
                                <div key={subcat} className="fwt-subcat-section">
                                  <h5 className="fwt-subcat-heading">{subcat}</h5>
                                  <div className="fwt-subcat-checkboxes">
                                    {WORKOUT_DATABASE[muscle][subcat].map(exercise => {
                                      const isChecked = (workoutModal.selectedWorkouts[muscle] || []).includes(exercise);
                                      return (
                                        <label key={exercise} className="fwt-checkbox-item">
                                          <input
                                            type="checkbox"
                                            checked={isChecked}
                                            onChange={(e) => handleToggleWorkout(muscle, exercise, e.target.checked)}
                                          />
                                          <span>{exercise}</span>
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="fwt-modal-footer">
              <button
                type="button"
                className="fwt-btn-modal-cancel"
                onClick={() => setWorkoutModal(prev => ({ ...prev, show: false }))}
              >
                Cancel
              </button>
              <button
                type="button"
                className="fwt-btn-modal-save"
                onClick={handleSaveWorkouts}
              >
                Save for {workoutModal.day}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="fwt-footer">
        <p>
          🔥 <strong>Fire Workout Tracker</strong> • Engineered for maximum gains &amp; consistency.
        </p>
        <p className="fwt-footer-sub">
          Proudly part of <a href="https://www.fireapps.in" target="_blank" rel="noopener noreferrer">FireApps</a> ecosystem.
        </p>
      </footer>
    </div>
  );
}
