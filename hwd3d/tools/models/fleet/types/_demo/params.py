"""Numbers of the smoke test: an invented strut-braced high-wing single that is no real type (design 1.1).  It carries every part and pivot kind the packer and the renderer must handle, so
its class is 'jet' (32 movers) although it has a propeller, spoilers on its wing and a nose wheel that folds away between fixed main legs.  Never shipped."""
from lib.params import Tab, TypeParams, V

D = lambda v, fact="design": V(v, "inf", fact)                         # invented value, basis row `design`
T = lambda rows, fact="design": Tab(rows, "inf", fact)

P = TypeParams(
    icao="DEMO", cls="jet", facts="facts.json", name="Library smoke test (no real type)",
    dims=dict(length=D(7.53, "length"), span=D(10.4, "span"), height=D(2.43, "height"), track=D(2.40, "track"), wheelbase=D(1.90, "wheelbase"), wing_area=D(14.47, "area")),
    attitude=dict(pitch=D(2.5), x0=D(3.05), z0=D(0.0), sink=D(0.02)),
    body=dict(crown=T([(0.62, 1.30), (0.9, 1.345), (1.3, 1.39), (1.72, 1.42), (1.80, 1.50), (1.95, 1.66), (2.15, 1.82), (2.35, 1.93), (2.6, 1.99), (3.0, 2.00), (3.4, 1.96), (3.9, 1.84), (4.3, 1.70),
                       (4.6, 1.60), (4.9, 1.56), (6.0, 1.54), (6.8, 1.52), (7.18, 1.505)]),
              keel=T([(0.62, 0.86), (0.8, 0.70), (1.1, 0.60), (1.5, 0.545), (1.9, 0.53), (2.6, 0.52), (3.2, 0.54), (4.0, 0.62), (5.0, 0.80), (6.0, 0.99), (7.0, 1.19), (7.18, 1.23)]),
              half=T([(0.62, 0.36), (0.8, 0.42), (1.2, 0.47), (1.72, 0.51), (2.2, 0.545), (2.8, 0.555), (3.4, 0.54), (4.2, 0.44), (5.0, 0.34), (6.0, 0.21), (7.0, 0.085), (7.18, 0.06)]),
              zmw=T([(0.62, 1.08), (1.72, 1.10), (2.8, 1.15), (4.2, 1.20), (5.5, 1.30), (7.18, 1.38)]),
              n_top=T([(0.62, 2.4), (1.7, 2.5), (2.5, 3.0), (4.2, 2.6), (7.18, 2.2)]), n_bot=T([(0.62, 2.5), (1.7, 3.0), (3.5, 3.0), (5.0, 2.5), (7.18, 2.1)]),
              box=T([(0.62, 0.2, 0.16, 0.16), (1.6, 0.3, 0.14, 0.14), (2.3, 0.85, 0.11, 0.12), (3.6, 0.85, 0.11, 0.12), (5.0, 0.4, 0.10, 0.10), (7.18, 0.0, 0.05, 0.05)]),
              creases={"crown": T((1.72,))}, ends=("open", "open")),
    glazing=dict(ws_front=T([(0.0, 1.735), (0.25, 1.75), (0.42, 1.80), (0.52, 1.90)]), ws_post=T([(2.03, 1.42), (2.34, 1.90)]), ws_top=T([(0.0, 2.335), (0.6, 2.335)]), ws_r=T((0.06, 0.05)),
                 door=T([(2.17, 1.43), (2.43, 1.84), (2.98, 1.84), (3.00, 1.43)]), door_r=T((0.06, 0.05, 0.06, 0.06)), door_bar=T([(2.0, 1.60), (3.1, 1.60)]),
                 rear=T([(3.14, 1.43), (3.14, 1.83), (3.55, 1.80), (3.86, 1.55), (3.84, 1.46)]), r=D(0.06),
                 back_front=T([(4.02, 1.60), (4.00, 1.90)]), back_sill=T([(3.9, 1.60), (4.62, 1.52)]), back_aft=T([(0.0, 4.52), (0.4, 4.40)]),
                 frame=D(0.028), strip=D(0.022), bulge=D(0.018)),
    doors=dict(outline=T([(2.10, 0.72), (2.10, 1.42), (2.40, 1.875), (3.04, 1.875), (3.07, 0.72)]), r=T((0.08, 0.10, 0.05, 0.06, 0.08)), handle=T((2.95, 1.30)), hinges=T([(2.105, 0.86), (2.105, 1.30)]),
               baggage=T([(3.42, 0.86), (3.42, 1.32), (3.86, 1.32), (3.86, 0.86)])),
    wing=dict(stations=T([(0.0, 2.36, 1.55, 2.00, 1.5), (2.6, 2.36, 1.55, 2.09, 1.5), (5.0, 2.48, 1.12, 2.18, -1.0)]), section=T((0.02, 0.4, 0.12)), y_flap=T((0.66, 2.56)), y_aileron=T((2.60, 4.97)),
              flap_lo=D(0.70), flap_lip=D(0.78), flap_hinge=T((0.755, -0.06)), flap_max=D(30.0), flap_settings=T((0, 10, 20, 30)), travel=T((0.05, -0.01)), xh_aileron=T((0.78, 0.74)),
              aileron_range=T((-20.0, 15.0)), aileron_tab=T((3.0, 3.5, 0.90)), tab_gearing=D(-0.4), spoiler=T((1.1, 2.1, 0.55, 0.66)), spoiler_open=D(50.0), bead_flap=T((0.076, 0.003)),
              bead_aileron=T((0.090, 0.004)), tip=T((0.20, 0.03)), root=T((0.06, 0.05, 0.10)), lamp_bay=T((3.30, 3.62, 0.07, 0.05)),
              strut=T([(2.62, 0.50, 0.62), (2.78, 2.35, 1.98)]), strut_chord=D(0.13), strut_t=D(0.42), strut_cuff=T((0.06, 0.03)), ribs=T((0.86, 1.30, 1.75, 2.20, 2.58, 3.05, 3.65, 4.25, 4.85)),
              spars=T((0.25, 0.60))),
    tail=dict(stab=T([(0.0, 6.55, 0.95, 1.38, 0.0), (1.60, 6.80, 0.66, 1.38, 0.0)]), t_stab=D(0.09), y_elevator=T((0.085, 1.60)), elevator_inner=T((0.23, 0.09)), xh_elevator=D(0.58), horn_elevator=T((1.44, 0.30)),
              elevator_range=T((-25.0, 20.0)), elevator_tab=T((0.30, 1.10, 0.86)), tab_range=T((-20.0, 20.0)), bead=T((0.090, 0.003)), root=T((0.03, 0.025)),
              fin=T([(1.45, 6.30, 1.35, 0.0, 0.0), (2.55, 7.05, 0.72, 0.0, 0.0)]), t_fin=D(0.09), z_rudder=T((1.56, 2.55)), xh_rudder=D(0.62), horn_rudder=T((2.38, 0.35)), rudder_range=T((-17.0, 17.0)),
              foot=T([(7.20, 1.56), (7.64, 1.56), (7.61, 1.22), (7.42, 1.16), (7.24, 1.24)]), dorsal=T([(5.2, 1.556), (5.9, 1.62), (6.35, 1.72), (6.56, 1.83)])),
    gear=dict(main=T((3.05, 1.20)), main_root=T((2.98, 0.47, 0.60)), leg=T([(0.0, 0.045, 0.020, 2.4), (0.6, 0.034, 0.017, 2.2), (1.0, 0.026, 0.015, 2.0)]), tyre_main=T((0.42, 0.15)), rim_main=D(0.152),
              nose=D(1.15), nose_top=T((1.50, 0.0, 0.74)), tyre_nose=T((0.34, 0.125)), rim_nose=D(0.127), retract=D(-119.0), pedal=D(12.0), brace_a=T((0.30, 0.0, 0.04)), brace_b=D(0.30),
              brace_links=T((0.30, 0.26)), bay=T((1.28, 2.44, 0.125)), door_open=D(88.0)),
    power=dict(kind="prop", blades=D(2), dia=D(1.86), pitch="constant", rpm_run=D(2400.0), rpm_idle=D(800.0), hub=T((0.53, 0.0, 1.10)), spinner=T((0.155, 0.29, 0.06)), feather=D(20.0), reverse=D(0.0),
               inlets=T([(0.205, 1.13, 0.085, 0.060, 0.045)]), split_z=D(1.10), cowl_end=D(1.70), exhaust=T((1.02, 0.17, 0.66, 0.028, 0.16))),
    rotor=dict(blades=D(2), dia=D(9.0), chord=D(0.25), droop=D(3.0), cone=D(3.0), rpm=D(400.0), ratio=D(6.0), hub=T((3.1, 0.0, 3.04)), tail_dia=D(1.4), tail_hub=T((7.3, -0.30, 1.95))),
    interior=dict(floor=D(0.93), seats=T([(2.32, 0.25), (3.06, 0.24)]), panel=T((2.02, 1.17, 1.50))),
    details=dict(rivet_pitch=D(0.025), rivet_head=D(0.0045)),
    livery=dict(exclude=["*:Poppy"]),
    look=dict(prop_blade=dict(spec=0.3)),
)
