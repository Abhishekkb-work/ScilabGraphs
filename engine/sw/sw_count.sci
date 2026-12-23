function n = sw_count(v)
    // Number of items in what fromJSON returned, which may be a list or an array of structures.
    if type(v) == 15 then n = length(v); else n = size(v, "*"); end
endfunction
