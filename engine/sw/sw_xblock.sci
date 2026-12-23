function b = sw_xblock(o, ref)
    // Describes one block for the diagram editor.
    g = o.graphics;
    e = list(); fixed = %t;
    if type(g.exprs) == 10 then
        e = list(g.exprs(:)'); fixed = %f;
    end
    sup = or(o.gui == ["SUPER_f" "CLKOUTV_f_none"]);
    if type(o.model.sim) == 10 then
        sup = or(o.model.sim == ["super" "csuper" "asuper"]);
    end
    flip = %t; theta = 0;
    if or(fieldnames(g) == "flip") then flip = g.flip; end
    if or(fieldnames(g) == "theta") then theta = g.theta; end
    b = struct("ref", ref, "name", o.gui, "x", g.orig(1), "y", g.orig(2), "w", g.sz(1), "h", g.sz(2), "flip", flip, "theta", theta, ..
               "exprs", e, "custom", fixed, "super", sup, "style", strcat(g.style), "label", strcat(g.id), ..
               "in", size(g.pin, "*"), "out", size(g.pout, "*"), "ein", size(g.pein, "*"), "eout", size(g.peout, "*"), ..
               "iin", list(g.in_implicit(:)'), "iout", list(g.out_implicit(:)'));
endfunction
