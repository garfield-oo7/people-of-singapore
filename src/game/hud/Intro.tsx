'use client'

import { useEffect, useState } from 'react'
import { useProgress } from '@react-three/drei'
import { useGame } from '../store'
import { useDirectory } from '../people/directory'
import { districtInfo, homeDistrict } from '../districts/registry'
import { requestLook } from '../player/input'
import { guestOnly, useAccess } from '../access'
import { useOnboarding } from '../onboarding'
import { loadDistrictScene } from '../world/DistrictWorld'
import { LegalLinks } from './BootCheck'

/** Title screen over a slow cinematic orbit of the block. */
export function Intro({ retryScene }: { retryScene?: () => void }) {
  const phase = useGame((s) => s.phase)
  const ready = useGame((s) => s.ready)
  const enter = useGame((s) => s.enter)
  const district = useGame((s) => s.district)
  const me = useDirectory((s) => s.me)
  const [entering, setEntering] = useState(false)
  const [slow, setSlow] = useState(false)
  const { progress } = useProgress()
  const pct = ready ? 100 : Math.min(99, Math.round(progress))
  // invite landing (?invite=CODE): check the code while the city loads, greet them with who vouched
  const linkCode = useAccess((s) => s.linkCode)
  const codeState = useAccess((s) => s.codeState)
  const inviter = useAccess((s) => s.inviter)
  const invited = !me && !!linkCode && codeState === 'ok' && !!inviter

  useEffect(() => {
    if (ready) return
    const timer = setTimeout(() => setSlow(true), 30_000)
    return () => clearTimeout(timer)
  }, [ready])

  useEffect(() => {
    const a = useAccess.getState()
    if (!a.linkCode || useDirectory.getState().me) return
    useAccess.setState({ code: a.linkCode })
    void a.checkCode()
  }, [])

  const start = async () => {
    if (!ready || entering) return
    const home = me ? homeDistrict(me.location) : district
    if (home !== district) {
      setEntering(true)
      try {
        await loadDistrictScene(home)
        useGame.getState().setDistrict(home)
      } catch {
        useGame.getState().showToast('COULD NOT LOAD DISTRICT. TRY AGAIN.', 'bad')
        return
      } finally {
        setEntering(false)
      }
    }
    enter()
    if (guestOnly) requestLook()
  }

  // straight into the gate, on the code step with the ✓ already showing
  const accept = () => {
    if (!ready) return
    enter()
    useOnboarding.getState().setStep(0)
    useGame.getState().startCreate()
  }

  return (
    // once faded out, the title (legal links included) leaves the focus order and the accessibility tree
    <div className={`intro${phase !== 'intro' ? ' intro--gone' : ''}${ready ? ' intro--ready' : ''}`} inert={phase !== 'intro'}>
      <div className="intro-shade" />
      <div className="intro-tag slant">
        <span className="unslant">EARLY ACCESS</span>
      </div>
      <LegalLinks />
      {invited ? (
        <div className="intro-title intro-title--invite">
          <div className="intro-kicker">YOU’RE INVITED</div>
          <h1>{inviter.name.split(' ')[0].toUpperCase()} INVITED YOU</h1>
          {inviter.role && <p className="intro-invite-role">{inviter.role}</p>}
          <p>Walk the city of designers and builders. When you’re ready, you go live — no review.</p>
        </div>
      ) : (
        <div className="intro-title">
          <div className="intro-kicker">PEOPLE OF</div>
          <h1>SINGAPORE</h1>
          <p>Walk the city. Meet the people who design it.</p>
          {!me && <p className="intro-note">{guestOnly ? 'Explore with sample residents. Open Pause to customise your local player.' : 'Explore as a guest. Sign in or join to appear on the map.'}</p>}
        </div>
      )}
      <div className="intro-cta">
        {retryScene ? (
          <button className="btn-primary slant" onClick={retryScene} autoFocus>
            <span className="unslant">RETRY LOADING DISTRICT ▸</span>
          </button>
        ) : ready ? (
          invited ? (
            <>
              <button className="btn-primary slant" onClick={accept} autoFocus>
                <span className="unslant">ACCEPT INVITE ▸</span>
              </button>
              <button className="intro-later" onClick={start}>
                LOOK AROUND FIRST
              </button>
            </>
          ) : (
            <button className="btn-primary slant" onClick={start} disabled={entering} autoFocus>
              <span className="unslant">{entering ? 'LOADING DISTRICT…' : me ? `ENTER ${districtInfo(homeDistrict(me.location)).title} AS ${me.name.split(' ')[0].toUpperCase()} ▸` : `ENTER ${districtInfo(district).title} ▸`}</span>
            </button>
          )
        ) : slow ? (
          <button className="intro-later" onClick={() => location.reload()}>
            STILL LOADING… RELOAD CITY
          </button>
        ) : (
          <div className="loader slant">
            <div className="loader-fill" style={{ width: `${pct}%` }} />
            <span className="unslant loader-label">PAINTING THE CITY… {pct}%</span>
          </div>
        )}
      </div>
    </div>
  )
}
