function d = sw_describe(name, v)
    t = typeof(v);
    s = [1 1];
    if or(type(v) == [13 130 11]) then
        t = "function"; s = [];
    elseif execstr("s = size(v);", "errcatch") <> 0 then
        s = [];
    end
    if typeof(s) == "list" then
        s = [];
    end
    p = "";
    if s <> [] & prod(s) == 1 & or(type(v) == [1 2 4 8 10]) then
        p = part(sw_text(v), 1:120);
    elseif s <> [] & prod(s) > 0 & prod(s) <= 16 & size(s, "*") == 2 & or(type(v) == [1 4 10]) then
        if execstr("p = sci2exp(v, 0);", "errcatch") <> 0 then p = ""; end
        p = part(p, 1:120);
    end
    c = %f;
    if type(v) == 1 then
        c = ~isreal(v);
    end
    d = struct("name", name, "type", t, "size", list(s), "complex", c, "preview", stripblanks(p));
endfunction
