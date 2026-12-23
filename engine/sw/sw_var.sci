function r = sw_var(sw__q)
    // One page of a variable. Tables use exact text; other types list their parts or show Scilab's own expression.
    sw__v = evstr(sw__q.name); q = sw__q;
    r = sw_describe(q.name, sw__v);
    r.kind = "text"; r.text = ""; r.cells = list(); r.row = q.row; r.col = q.col; r.editable = %f; r.parts = list();
    ty = type(sw__v); t = typeof(sw__v);
    if or(ty == [1 2 4 8 10]) & ndims(sw__v) == 2 then
        [m, n] = size(sw__v);
        if m * n == 0 then
            r.text = "[]";
            return
        end
        p = sw__v(q.row:min(m, q.row + q.rows - 1), q.col:min(n, q.col + q.cols - 1));
        r.kind = "grid"; r.cells = list(sw_text(p)); r.editable = or(ty == [1 4 8 10]);
    elseif or(t == ["st" "list" "tlist" "mlist" "ce" "rational" "state-space"]) & size(sw__v, "*") <= 1000 then
        r.kind = "parts";
        if t == "st" & size(sw__v, "*") == 1 then
            f = fieldnames(sw__v);
            for i = 1:min(200, size(f, "*"))
                r.parts($ + 1) = sw_describe(f(i), sw__v(f(i)));
            end
        elseif t == "ce" then
            for i = 1:min(200, size(sw__v, "*"))
                r.parts($ + 1) = sw_describe(msprintf("{%d}", i), sw__v{i});
            end
        elseif or(type(sw__v) == [15 16]) then
            for i = 1:min(200, length(sw__v))
                r.parts($ + 1) = sw_describe(msprintf("(%d)", i), sw__v(i));
            end
        else
            r.kind = "text"; r.text = "Type the variable name in the console to see it.";
        end
    else
        if execstr("s = sci2exp(sw__v, 0);", "errcatch") == 0 & length(s) < 20000 then
            r.text = s;
        else
            r.text = "Type the variable name in the console to see it.";
        end
    end
endfunction
