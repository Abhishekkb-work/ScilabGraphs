function o = sw_xmake(b, base)
    // Rebuilds one block: the original object when there is one, otherwise a fresh block from Scilab.
    if b.ref > 0 then
        o = base.objs(b.ref);
    else
        execstr("o = " + b.name + "(""define"");");
    end
    if typeof(o) == "Block" then
        if type(o.graphics.exprs) == 10 & b.exprs <> [] then
            e = b.exprs;
            if typeof(e) == "list" then e = strcat(string(e(1))); end
            if size(e, "*") == size(o.graphics.exprs, "*") then
                o.graphics.exprs = matrix(string(e), size(o.graphics.exprs));
            end
        end
        if or(fieldnames(o.graphics) == "flip") then o.graphics.flip = b.flip; end
        if or(fieldnames(o.graphics) == "theta") then o.graphics.theta = b.theta; end
        o.graphics.id = b.label;
        if b.copy then o.model.uid = ""; end
    end
    o.graphics.orig = [b.x b.y];
    o.graphics.sz = [b.w b.h];
endfunction
