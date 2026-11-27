import React, { useState, useEffect, useMemo } from 'react';
import confetti from 'canvas-confetti';
import { WORKOUT_DATABASE, MUSCLE_ICONS, sortMuscleGroups, DEFAULT_WEEKLY_SPLIT } from './workoutDatabase';
import './FireWorkoutTracker.css';

const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default function FireWorkoutTracker() {
  // Theme State
  const [isDarkMode, setIsDarkMode] = useState(() => {
    const saved = localStorage.getItem('fwt_dark_mode');
    return saved !== null ? JSON.parse(saved) : true;
  });

  // Schedule & History State
  const [workoutSchedule, setWorkoutSchedule] = useState(() => {
    const saved = localStorage.getItem('fwt_schedule');
    return saved ? JSON.parse(saved) : DEFAULT_WEEKLY_SPLIT;
  });

  const [workoutHistory, setWorkoutHistory] = useState(() => {
    const saved = localStorage.getItem('fwt_history');
    return saved ? JSON.parse(saved) : [];
  });

  // Active UI Navigation
  const [expandedDays, setExpandedDays] = useState({});
  const [cardViewMode, setCardViewMode] = useState({});
  const [cardDatePointer, setCardDatePointer] = useState({});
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

  // Touch Swipe State
  const [touchStartVal, setTouchStartVal] = useState(0);
  const [touchEndVal, setTouchEndVal] = useState(0);

  // Save to localStorage
  useEffect(() => {
    localStorage.setItem('fwt_dark_mode', JSON.stringify(isDarkMode));
    document.body.className = isDarkMode ? 'theme-dark' : 'theme-light';
  }, [isDarkMode]);

  useEffect(() => {
    localStorage.setItem('fwt_schedule', JSON.stringify(workoutSchedule));
  }, [workoutSchedule]);

  useEffect(() => {
    localStorage.setItem('fwt_history', JSON.stringify(workoutHistory));
  }, [workoutHistory]);

  // Date helper functions
  const getLocalDateStringYMD = (targetDayName) => {
    const now = new Date();
    const currentDayIdx = (now.getDay() + 6) % 7; // Monday = 0, Sunday = 6
    const targetIdx = DAYS_OF_WEEK.indexOf(targetDayName);
    const diff = targetIdx - currentDayIdx;
    
    const targetDate = new Date(now);
    targetDate.setDate(now.getDate() + diff);
    
    const yyyy = targetDate.getFullYear();
    const mm = String(targetDate.getMonth() + 1).padStart(2, '0');
    const dd = String(targetDate.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const getLocalDateStringForDateNameFromYMD = (ymdStr) => {
    if (!ymdStr) return '';
    const parts = ymdStr.split('-');
    if (parts.length !== 3) return ymdStr;
    const date = new Date(parts[0], parts[1] - 1, parts[2]);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const getLocalDateStringForDayName = (targetDayName) => {
    const ymd = getLocalDateStringYMD(targetDayName);
    return getLocalDateStringForDateNameFromYMD(ymd);
  };

  // Auto-expand today's card on mount
  useEffect(() => {
    const todayIndex = (new Date().getDay() + 6) % 7;
    const todayName = DAYS_OF_WEEK[todayIndex];
    setExpandedDays({ [todayName]: true });

    const dates = {};
    DAYS_OF_WEEK.forEach(d => {
      dates[d] = getLocalDateStringYMD(d);
    });
    setCardDatePointer(dates);
  }, []);

  // Timer Tick
  useEffect(() => {
    let interval = null;
    if (isTimerRunning && restTimerSeconds > 0) {
      interval = setInterval(() => {
        setRestTimerSeconds(prev => prev - 1);
      }, 1000);
    } else if (restTimerSeconds === 0) {
      setIsTimerRunning(false);
      try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(800, audioCtx.currentTime);
        osc.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.3);
      } catch (e) {
        // audio fallback
      }
    }
    return () => clearInterval(interval);
  }, [isTimerRunning, restTimerSeconds]);

  // Overall Stats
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
      if (h.workouts) {
        Object.keys(h.workouts).forEach(m => {
          const exercises = h.workouts[m] || [];
          exercises.forEach(ex => {
            (ex.sets || []).forEach(s => {
              if (s.weight && s.reps) {
                totalVolumeKg += (Number(s.weight) || 0) * (Number(s.reps) || 0);
              }
              if (s.time) {
                totalCardioMins += Number(s.time) || 0;
              }
            });
          });
        });
      }
    });

    return {
      plannedCount,
      finishedThisWeek,
      totalVolumeKg: Math.round(totalVolumeKg),
      totalCardioMins
    };
  }, [workoutSchedule, workoutHistory]);

  // Modal Handlers
  const handleModalDayChange = (newDay) => {
    const existingForDay = workoutSchedule[newDay] || {};
    const muscles = Object.keys(existingForDay);
    const selectedWorkoutsNames = {};
    muscles.forEach(muscle => {
      const list = existingForDay[muscle] || [];
      selectedWorkoutsNames[muscle] = list.map(e => typeof e === 'string' ? e : e.name);
    });

    setWorkoutModal(prev => ({
      ...prev,
      day: newDay,
      selectedMuscles: muscles,
      selectedWorkouts: selectedWorkoutsNames
    }));
    setExpandedWorkoutsDropdown(null);
  };

  const handleOpenWorkoutModal = (day = 'Monday') => {
    const existingForDay = workoutSchedule[day] || {};
    const muscles = Object.keys(existingForDay);
    const selectedWorkoutsNames = {};
    muscles.forEach(muscle => {
      const list = existingForDay[muscle] || [];
      selectedWorkoutsNames[muscle] = list.map(e => typeof e === 'string' ? e : e.name);
    });

    setWorkoutModal({
      show: true,
      day: day,
      selectedMuscles: muscles,
      selectedWorkouts: selectedWorkoutsNames
    });
    setExpandedWorkoutsDropdown(null);
  };

  const handleToggleWorkout = (muscle, exercise, checked) => {
    setWorkoutModal(prev => {
      const prevSelected = prev.selectedWorkouts[muscle] || [];
      const nextSelected = checked
        ? [...prevSelected, exercise]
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
          } else {
            return {
              name: exName,
              setsCount: 3,
              sets: Array.from({ length: 3 }, () => (muscle === 'Cardio' ? { time: '' } : { weight: '', reps: '' }))
            };
          }
        });
      }
    });

    setWorkoutSchedule(prev => ({
      ...prev,
      [day]: dayData
    }));
    setWorkoutModal(prev => ({ ...prev, show: false }));
  };

  const handleClearWorkoutsForDay = (day) => {
    if (window.confirm(`Are you sure you want to clear all workouts for ${day}?`)) {
      setWorkoutSchedule(prev => ({
        ...prev,
        [day]: {}
      }));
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
      const currentPointer = cardDatePointer[day] || currentWeekYMD;
      if (currentPointer === currentWeekYMD) {
        const date = new Date(currentWeekYMD);
        date.setDate(date.getDate() - 7);
        const yMD = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        setCardDatePointer(prev => ({ ...prev, [day]: yMD }));
      }
    }
  };

  const handleNavigateCardDate = (day, direction) => {
    setCardDatePointer(prev => {
      const currentDateStr = prev[day] || getLocalDateStringYMD(day);
      const currentDate = new Date(currentDateStr);

      if (direction === 'backward') {
        currentDate.setDate(currentDate.getDate() - 7);
      } else if (direction === 'forward') {
        const maxDateStr = getLocalDateStringYMD(day);
        if (currentDateStr >= maxDateStr) return prev;
        currentDate.setDate(currentDate.getDate() + 7);
      }

      const yyyy = currentDate.getFullYear();
      const mm = String(currentDate.getMonth() + 1).padStart(2, '0');
      const dd = String(currentDate.getDate()).padStart(2, '0');
      const nextDateStr = `${yyyy}-${mm}-${dd}`;

      const maxDateStr = getLocalDateStringYMD(day);
      setCardViewMode(vMode => ({
        ...vMode,
        [day]: nextDateStr === maxDateStr ? 'current' : 'previous'
      }));

      return {
        ...prev,
        [day]: nextDateStr
      };
    });
  };

  const handleCardSetCountChange = (day, muscle, exIndex, count, targetDateStr) => {
    const currentDateStr = targetDateStr || cardDatePointer[day] || getLocalDateStringYMD(day);
    const dateLabel = getLocalDateStringForDateNameFromYMD(currentDateStr);
    const resolvedWorkouts = resolveCardWorkouts(day, currentDateStr);

    const nextWorkouts = {};
    Object.keys(resolvedWorkouts).forEach(m => {
      nextWorkouts[m] = resolvedWorkouts[m].map(ex => ({ ...ex }));
    });

    const exercises = nextWorkouts[muscle] || [];
    let exObj = exercises[exIndex];
    if (!exObj) return;

    exObj.setsCount = count;
    const nextSets = [...(exObj.sets || [])];
    const isCardio = muscle.toLowerCase() === 'cardio';
    if (nextSets.length < count) {
      while (nextSets.length < count) {
        nextSets.push(isCardio ? { time: '' } : { weight: '', reps: '' });
      }
    } else if (nextSets.length > count) {
      nextSets.splice(count);
    }
    exObj.sets = nextSets;
    exercises[exIndex] = exObj;
    nextWorkouts[muscle] = exercises;

    setWorkoutHistory(prev => {
      const idx = prev.findIndex(h => h.date === currentDateStr);
      const updatedItem = {
        id: idx >= 0 ? prev[idx].id : `${currentDateStr}-${day}`,
        date: currentDateStr,
        dateLabel: dateLabel,
        day: day,
        workouts: nextWorkouts,
        loggedAt: new Date().toISOString()
      };
      if (idx >= 0) {
        const nextHistory = [...prev];
        nextHistory[idx] = updatedItem;
        return nextHistory;
      } else {
        return [...prev, updatedItem];
      }
    });
  };

  const handleCardSetLogChange = (day, muscle, exIndex, setIdx, field, value, targetDateStr) => {
    const currentDateStr = targetDateStr || cardDatePointer[day] || getLocalDateStringYMD(day);
    const dateLabel = getLocalDateStringForDateNameFromYMD(currentDateStr);
    const resolvedWorkouts = resolveCardWorkouts(day, currentDateStr);

    const nextWorkouts = {};
    Object.keys(resolvedWorkouts).forEach(m => {
      nextWorkouts[m] = resolvedWorkouts[m].map(ex => ({ ...ex }));
    });

    const exercises = nextWorkouts[muscle] || [];
    let exObj = exercises[exIndex];
    if (!exObj) return;

    const nextSets = [...(exObj.sets || [])];
    nextSets[setIdx] = { ...nextSets[setIdx], [field]: value };
    exObj.sets = nextSets;
    exercises[exIndex] = exObj;
    nextWorkouts[muscle] = exercises;

    setWorkoutHistory(prev => {
      const idx = prev.findIndex(h => h.date === currentDateStr);
      const updatedItem = {
        id: idx >= 0 ? prev[idx].id : `${currentDateStr}-${day}`,
        date: currentDateStr,
        dateLabel: dateLabel,
        day: day,
        workouts: nextWorkouts,
        loggedAt: new Date().toISOString()
      };
      if (idx >= 0) {
        const nextHistory = [...prev];
        nextHistory[idx] = updatedItem;
        return nextHistory;
      } else {
        return [...prev, updatedItem];
      }
    });
  };

  const handleFinishWorkoutSession = (day) => {
    const currentDateStr = cardDatePointer[day] || getLocalDateStringYMD(day);
    const dateLabel = getLocalDateStringForDateNameFromYMD(currentDateStr);
    const resolvedWorkouts = resolveCardWorkouts(day, currentDateStr);

    setWorkoutHistory(prev => {
      const idx = prev.findIndex(h => h.date === currentDateStr);
      const updatedItem = {
        id: idx >= 0 ? prev[idx].id : `${currentDateStr}-${day}`,
        date: currentDateStr,
        dateLabel: dateLabel,
        day: day,
        workouts: resolvedWorkouts,
        isFinished: true,
        finishedAt: new Date().toISOString()
      };
      if (idx >= 0) {
        const nextHistory = [...prev];
        nextHistory[idx] = updatedItem;
        return nextHistory;
      } else {
        return [...prev, updatedItem];
      }
    });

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
    setTouchStartVal(e.targetTouches[0].clientX);
  };

  const handleTouchMove = (e) => {
    setTouchEndVal(e.targetTouches[0].clientX);
  };

  const handleTouchEnd = (day) => {
    if (!expandedDays[day]) return;
    if (!touchStartVal || !touchEndVal) return;
    const diffX = touchStartVal - touchEndVal;
    const threshold = 50;
    if (Math.abs(diffX) > threshold) {
      if (diffX > 0) {
        handleNavigateCardDate(day, 'forward');
      } else {
        handleNavigateCardDate(day, 'backward');
      }
    }
    setTouchStartVal(0);
    setTouchEndVal(0);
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
              <div className="fwt-stat-label">This Week's Sessions</div>
            </div>
          </div>
          <div className="fwt-stat-card">
            <div className="fwt-stat-icon">⚖️</div>
            <div>
              <div className="fwt-stat-value">{stats.totalVolumeKg.toLocaleString()} kg</div>
              <div className="fwt-stat-label">Total Volume Lifted</div>
            </div>
          </div>
          <div className="fwt-stat-card">
            <div className="fwt-stat-icon">🏃</div>
            <div>
              <div className="fwt-stat-value">{stats.totalCardioMins} mins</div>
              <div className="fwt-stat-label">Cardio Completed</div>
            </div>
          </div>
        </section>

        {/* Days Grid */}
        <section className="fwt-days-grid">
          {DAYS_OF_WEEK.map(day => {
            const dayData = workoutSchedule[day] || {};
            const muscleGroups = sortMuscleGroups(Object.keys(dayData));
            const hasWorkouts = muscleGroups.length > 0;

            const dateStr = getLocalDateStringForDayName(day);
            const todayIndex = (new Date().getDay() + 6) % 7;
            const isDayToday = DAYS_OF_WEEK[todayIndex] === day;
            const isExpanded = !!expandedDays[day];
            const currentMode = cardViewMode[day] || 'current';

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
                  <div 
                    className="fwt-day-card-header-clickable"
                    onClick={() => setExpandedDays(prev => ({ ...prev, [day]: !prev[day] }))}
                  >
                    <h3 className="fwt-day-title">
                      {day}
                      {dateStr && <span className="fwt-date-badge">{dateStr}</span>}
                      {isDayToday && <span className="fwt-today-pill">Today</span>}
                    </h3>
                  </div>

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
                          <div className="fwt-card-pane">
                            <div className="fwt-pane-date-nav">
                              <button
                                type="button"
                                onClick={() => handleNavigateCardDate(day, 'backward')}
                                className="fwt-nav-date-btn"
                              >
                                ◀ Prev Week
                              </button>
                              <span className="fwt-nav-date-label">
                                📅 {getLocalDateStringForDateNameFromYMD(cardDatePointer[day] || getLocalDateStringYMD(day))}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleNavigateCardDate(day, 'forward')}
                                className="fwt-nav-date-btn"
                                disabled={(cardDatePointer[day] || getLocalDateStringYMD(day)) >= getLocalDateStringYMD(day)}
                              >
                                Next Week ▶
                              </button>
                            </div>

                            {(() => {
                              const prevDateStr = cardDatePointer[day] || getLocalDateStringYMD(day);
                              const prevSessionLog = workoutHistory.find(h => h.date === prevDateStr);
                              const isPrevFinished = !!(prevSessionLog && prevSessionLog.isFinished);
                              const resolvedWorkouts = resolveCardWorkouts(day, prevDateStr);
                              const resolvedMuscles = sortMuscleGroups(Object.keys(resolvedWorkouts));
                              const hasResolvedWorkouts = resolvedMuscles.length > 0;

                              return (
                                <>
                                  {isPrevFinished && (
                                    <button
                                      type="button"
                                      onClick={() => handleUnlockWorkoutSession(day, prevDateStr)}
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
                                                  <div key={exIndex} className="fwt-exercise-row-card">
                                                    <div className="fwt-exercise-row-top">
                                                      <span className="fwt-exercise-name">{exObj.name}</span>
                                                      <select
                                                        value={exObj.setsCount || 0}
                                                        disabled={isPrevFinished}
                                                        onChange={(e) => handleCardSetCountChange(day, muscle, exIndex, Number(e.target.value), prevDateStr)}
                                                        className="fwt-sets-select"
                                                      >
                                                        <option value={0}>0 Sets</option>
                                                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => (
                                                          <option key={n} value={n}>{n} Set{n > 1 ? 's' : ''}</option>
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
                                                                    placeholder="0"
                                                                    value={setLog.time || ''}
                                                                    disabled={isPrevFinished}
                                                                    onChange={(e) => handleCardSetLogChange(day, muscle, exIndex, setIdx, 'time', e.target.value, prevDateStr)}
                                                                    className="fwt-set-input"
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
                                                                  placeholder="0"
                                                                  value={setLog.weight || ''}
                                                                  disabled={isPrevFinished}
                                                                  onChange={(e) => handleCardSetLogChange(day, muscle, exIndex, setIdx, 'weight', e.target.value, prevDateStr)}
                                                                  className="fwt-set-input"
                                                                />
                                                                <span className="fwt-unit-label">kg</span>
                                                              </div>
                                                              <div className="fwt-input-unit-wrapper">
                                                                <input
                                                                  type="number"
                                                                  placeholder="0"
                                                                  value={setLog.reps || ''}
                                                                  disabled={isPrevFinished}
                                                                  onChange={(e) => handleCardSetLogChange(day, muscle, exIndex, setIdx, 'reps', e.target.value, prevDateStr)}
                                                                  className="fwt-set-input"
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
                                    </div>
                                  ) : (
                                    <div className="fwt-rest-day-box">
                                      <span className="fwt-rest-icon">💤</span>
                                      <p className="fwt-rest-text">Rest Day</p>
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </div>

                          {/* Pane 2: Current Week */}
                          <div className="fwt-card-pane">
                            {(() => {
                              const currentWeekYMD = getLocalDateStringYMD(day);
                              const currentSessionLog = workoutHistory.find(h => h.date === currentWeekYMD);
                              const isCurrentFinished = !!(currentSessionLog && currentSessionLog.isFinished);
                              const resolvedWorkouts = resolveCardWorkouts(day, currentWeekYMD);
                              const resolvedMuscles = sortMuscleGroups(Object.keys(resolvedWorkouts));
                              const hasResolvedWorkouts = resolvedMuscles.length > 0;

                              return (
                                <>
                                  {isCurrentFinished && (
                                    <button
                                      type="button"
                                      onClick={() => handleUnlockWorkoutSession(day, currentWeekYMD)}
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
                                                  <div key={exIndex} className="fwt-exercise-row-card">
                                                    <div className="fwt-exercise-row-top">
                                                      <span className="fwt-exercise-name">{exObj.name}</span>
                                                      <select
                                                        value={exObj.setsCount || 0}
                                                        disabled={isCurrentFinished}
                                                        onChange={(e) => handleCardSetCountChange(day, muscle, exIndex, Number(e.target.value), currentWeekYMD)}
                                                        className="fwt-sets-select"
                                                      >
                                                        <option value={0}>0 Sets</option>
                                                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => (
                                                          <option key={n} value={n}>{n} Set{n > 1 ? 's' : ''}</option>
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
                                                                    placeholder="0"
                                                                    value={setLog.time || ''}
                                                                    disabled={isCurrentFinished}
                                                                    onChange={(e) => handleCardSetLogChange(day, muscle, exIndex, setIdx, 'time', e.target.value, currentWeekYMD)}
                                                                    className="fwt-set-input"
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
                                                                  placeholder="0"
                                                                  value={setLog.weight || ''}
                                                                  disabled={isCurrentFinished}
                                                                  onChange={(e) => handleCardSetLogChange(day, muscle, exIndex, setIdx, 'weight', e.target.value, currentWeekYMD)}
                                                                  className="fwt-set-input"
                                                                />
                                                                <span className="fwt-unit-label">kg</span>
                                                              </div>
                                                              <div className="fwt-input-unit-wrapper">
                                                                <input
                                                                  type="number"
                                                                  placeholder="0"
                                                                  value={setLog.reps || ''}
                                                                  disabled={isCurrentFinished}
                                                                  onChange={(e) => handleCardSetLogChange(day, muscle, exIndex, setIdx, 'reps', e.target.value, currentWeekYMD)}
                                                                  className="fwt-set-input"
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

                                      {!isCurrentFinished && (
                                        <button
                                          type="button"
                                          onClick={() => handleFinishWorkoutSession(day)}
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
                                      <button 
                                        type="button" 
                                        className="fwt-btn-plan-day"
                                        onClick={() => handleOpenWorkoutModal(day)}
                                      >
                                        Plan Workout for {day}
                                      </button>
                                    </div>
                                  )}
                                </>
                              );
                            })()}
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
        <div className="fwt-modal-overlay">
          <div className="fwt-modal-card">
            <div className="fwt-modal-header">
              <h3>🏋️ Add / Edit Workouts</h3>
              <button 
                type="button" 
                className="fwt-btn-modal-close" 
                onClick={() => setWorkoutModal(prev => ({ ...prev, show: false }))}
              >
                ✕
              </button>
            </div>

            <div className="fwt-modal-body">
              {/* Day Selector */}
              <div className="fwt-modal-group">
                <label className="fwt-modal-label">Select Day of the Week</label>
                <select 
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
                        onClick={() => {
                          setWorkoutModal(prev => {
                            let nextMuscles = [...prev.selectedMuscles];
                            let nextWorkouts = { ...prev.selectedWorkouts };
                            if (isSelected) {
                              nextMuscles = nextMuscles.filter(m => m !== muscle);
                              delete nextWorkouts[muscle];
                            } else {
                              nextMuscles.push(muscle);
                              nextWorkouts[muscle] = nextWorkouts[muscle] || [];
                            }
                            return {
                              ...prev,
                              selectedMuscles: nextMuscles,
                              selectedWorkouts: nextWorkouts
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
                          <div 
                            className="fwt-accordion-header"
                            onClick={() => setExpandedWorkoutsDropdown(isExpanded ? null : muscle)}
                          >
                            <h4 className="fwt-accordion-title">
                              {MUSCLE_ICONS[muscle] || '💪'} {muscle}
                            </h4>
                            <div className="fwt-accordion-right">
                              <span className="fwt-count-chip">{selectedCount} selected</span>
                              <span className="fwt-chevron">{isExpanded ? '▲' : '▼'}</span>
                            </div>
                          </div>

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
          🔥 <strong>Fire Workout Tracker</strong> • Engineered for maximum gains & consistency.
        </p>
        <p className="fwt-footer-sub">
          Proudly part of <a href="https://www.fireapps.in" target="_blank" rel="noopener noreferrer">FireApps</a> ecosystem.
        </p>
      </footer>
    </div>
  );
}
